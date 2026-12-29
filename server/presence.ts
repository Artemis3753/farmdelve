// 마을 접속 상태(presence) — 지금 마을에 누가 어디 서 있는지 서로 알려 준다.
//
// HTTP와 달리 연결을 열어 두고 서버도 먼저 보낸다(WebSocket). 위치는 DB에 저장하지 않고
// 서버 메모리에만 둔다. 서버가 재시작하면 다들 다시 접속해서 알려 주면 되는 값이고, 서버가
// 한 대라 서버끼리 맞출 것도 없다.
//
// 전투와 달리 위치는 브라우저가 말하는 대로 믿는다. 구경용이라 속여서 얻는 것이 없다.
// 이름만은 서버가 DB에서 찾는다 — 브라우저가 보내면 남의 이름을 사칭할 수 있다.
//
// 브라우저 → 서버: enter {x, y, facing}, move {x, y, facing}
// 서버 → 브라우저: welcome {name, players}, joined {player}, moved {id, x, y, facing}, left {id}
// 나간다는 메시지는 없다. 연결이 닫히는 것이 곧 나가는 것이다.
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import { GUEST_COOKIE, playerIdFromToken } from './app.js';
import { getDisplayName } from './services/player.js';

// /api 아래에 두는 이유: vite의 개발 프록시와 CloudFront의 /api/* 규칙을 그대로 탄다.
export const PRESENCE_PATH = '/api/presence';

// 같은 플레이어가 새 연결을 열었을 때 옛 연결을 닫는 코드. 4000번대는 앱이 정해 쓰는 칸이다.
// 브라우저는 이 코드를 받으면 다시 접속하지 않아야 한다. 접속하면 두 탭이 서로를 계속 밀어낸다.
export const REPLACED_CODE = 4000;

const HEARTBEAT_MS = 30_000;

// 우리가 받는 메시지는 100바이트가 안 된다. ws의 기본 상한(100MiB)을 그대로 두면 큰 메시지
// 하나로 1GiB짜리 서버의 메모리를 채울 수 있다.
const MAX_PAYLOAD_BYTES = 1024;

// 한 연결에 쌓아 둘 수 있는 보낼 메시지의 상한. 메시지 하나가 약 80바이트라 800개쯤이다. 정상 연결은
// 거의 쌓이지 않으므로 넘으면 받지 않는 연결로 본다.
const MAX_BUFFERED_BYTES = 64 * 1024;

// client/src/village.js의 VILLAGE_WIDTH·VILLAGE_HEIGHT와 같아야 한다. 서버 빌드가 client
// 폴더를 읽지 않아서 옮겨 적었다. 벽까지는 검사하지 않는다 — 지도를 두 곳에 두게 된다.
const VILLAGE_WIDTH = 18;
const VILLAGE_HEIGHT = 10;
const FACINGS = ['up', 'down', 'left', 'right'] as const;

interface Spot {
  x: number;
  y: number;
  facing: (typeof FACINGS)[number];
}

interface Member {
  socket: WebSocket;
  name: string;
  // enter를 받기 전에는 null이다. 서 있는 자리를 모르므로 남들에게 보여 주지 않는다.
  spot: Spot | null;
}

// 브라우저가 보낸 글자를 믿을 수 있는 모양으로 바꾼다. 하나라도 틀리면 null.
function parseMessage(text: string): { type: 'enter' | 'move'; spot: Spot } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;

  const { type, x, y, facing } = data as Record<string, unknown>;
  if (type !== 'enter' && type !== 'move') return null;
  if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x >= VILLAGE_WIDTH) return null;
  if (typeof y !== 'number' || !Number.isInteger(y) || y < 0 || y >= VILLAGE_HEIGHT) return null;
  const known = FACINGS.find((f) => f === facing);
  if (!known) return null;

  return { type, spot: { x, y, facing: known } };
}

// WebSocket 연결 요청은 Express를 거치지 않아서 cookie-parser도 검문소도 돌지 않는다.
// Cookie 헤더에서 게스트 쿠키 한 칸만 직접 꺼낸다.
function guestTokenIn(header: string | undefined) {
  const pair = header?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${GUEST_COOKIE}=`));
  return pair?.slice(GUEST_COOKIE.length + 1);
}

export function attachPresence(server: Server) {
  // noServer: 포트를 새로 열지 않는다. 아래에서 HTTP 서버의 upgrade 요청을 직접 넘겨준다.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  // 키가 playerId라 한 플레이어는 마을에 한 명뿐이다.
  const members = new Map<number, Member>();

  function send(socket: WebSocket, message: object) {
    if (socket.readyState !== WebSocket.OPEN) return;
    // 상대가 받기를 멈추면 보낸 메시지가 서버 메모리에 쌓인다. 다른 사람이 계속 움직이기만 해도
    // 서버가 죽을 수 있어서, 너무 쌓인 연결은 끊는다. 끊기면 close가 와서 마을에서도 빠진다.
    if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      socket.terminate();
      return;
    }
    socket.send(JSON.stringify(message));
  }

  // 나를 뺀, 마을에 서 있는 모두에게. 아직 enter하지 않은 연결은 welcome으로 한꺼번에 받는다.
  function broadcast(fromId: number, message: object) {
    for (const [id, member] of members) {
      if (id !== fromId && member.spot) send(member.socket, message);
    }
  }

  function remove(playerId: number) {
    const member = members.get(playerId);
    if (!member) return;
    members.delete(playerId);
    if (member.spot) broadcast(playerId, { type: 'left', id: playerId });
  }

  function join(socket: WebSocket, playerId: number, name: string) {
    const old = members.get(playerId);
    if (old) {
      remove(playerId);
      old.socket.close(REPLACED_CODE, 'replaced');
    }

    const member: Member = { socket, name, spot: null };
    members.set(playerId, member);

    socket.on('message', (data) => {
      // 밀려난 연결이 닫히기 전에 보낸 메시지는 버린다.
      if (members.get(playerId) !== member) return;

      const message = parseMessage(data.toString());
      // 틀린 메시지는 조용히 버린다. 연결까지 끊을 만큼의 일이 아니다.
      if (!message) return;

      if (message.type === 'enter') {
        if (member.spot) return;
        const players = [...members]
          .filter(([, other]) => other.spot)
          .map(([id, other]) => ({ id, name: other.name, ...other.spot }));
        member.spot = message.spot;
        // name은 받는 사람 자신의 이름이다. 내 머리 위에도 같은 이름표를 단다.
        send(socket, { type: 'welcome', name, players });
        broadcast(playerId, { type: 'joined', player: { id: playerId, name, ...message.spot } });
        return;
      }

      if (!member.spot) return;
      member.spot = message.spot;
      broadcast(playerId, { type: 'moved', id: playerId, ...message.spot });
    });

    socket.on('close', () => {
      // 밀려난 옛 연결의 close가 새 연결을 지우면 안 된다.
      if (members.get(playerId) === member) remove(playerId);
    });
    // error 리스너가 없으면 깨진 프레임 하나에 서버 프로세스가 죽는다. 뒤이어 close가 온다.
    socket.on('error', (err) => console.error('presence socket error:', err.message));
  }

  // heartbeat: 랜선이 빠지거나 노트북이 잠들면 close가 오지 않아 그 사람이 마을에 계속 서
  // 있게 된다. 30초마다 ping을 보내고, 다음 차례까지 pong이 없으면 끊는다.
  const alive = new WeakSet<WebSocket>();
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.has(socket)) {
        socket.terminate();
        continue;
      }
      alive.delete(socket);
      socket.ping();
    }
  }, HEARTBEAT_MS);
  server.on('close', () => clearInterval(heartbeat));

  // upgrade: 평범한 HTTP 요청을 WebSocket으로 바꿔 달라는 요청. 바꿔 주기 전에 누구인지 확인한다.
  server.on('upgrade', async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    // DB를 기다리는 사이에 상대가 끊으면 error가 난다. 받아 주지 않으면 프로세스가 죽는다.
    const onSocketError = () => socket.destroy();
    socket.on('error', onSocketError);

    if (req.url !== PRESENCE_PATH) {
      socket.destroy();
      return;
    }

    try {
      const playerId = await playerIdFromToken(guestTokenIn(req.headers.cookie));
      if (playerId === null) {
        socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        return;
      }
      // 이름까지 연결 전에 읽는다. 연결한 뒤에 await하면 그 사이에 온 메시지를 놓친다.
      const name = await getDisplayName(playerId);

      wss.handleUpgrade(req, socket, head, (ws) => {
        socket.removeListener('error', onSocketError);
        alive.add(ws);
        ws.on('pong', () => alive.add(ws));
        join(ws, playerId, name);
      });
    } catch (err) {
      console.error('presence upgrade failed:', err);
      socket.destroy();
    }
  });
}
