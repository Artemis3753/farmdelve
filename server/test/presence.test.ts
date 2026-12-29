// 마을 접속(presence) — 진짜 HTTP 서버를 빈 포트에 띄우고 WebSocket으로 접속한다.
// supertest는 upgrade 요청을 다루지 못해서 여기만 포트를 연다.
//
// heartbeat(30초)는 시험하지 않는다.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { WebSocket } from 'ws';
import pool from '../db/pool.js';
import { createApp } from '../app.js';
import { attachPresence, PRESENCE_PATH, REPLACED_CODE } from '../presence.js';
import { createGuest } from '../services/guest.js';

describe('village presence', () => {
  let server: Server;
  let url: string;
  let sockets: WebSocket[];
  let tokens: string[];
  // 서버 쪽 TCP 연결. 접속한 순서대로 들어온다.
  let serverSockets: Duplex[];

  beforeEach(async () => {
    server = createApp().listen(0);
    attachPresence(server);
    serverSockets = [];
    server.on('connection', (socket) => serverSockets.push(socket));
    await new Promise((resolve) => server.once('listening', resolve));
    url = `ws://localhost:${(server.address() as AddressInfo).port}${PRESENCE_PATH}`;
    sockets = [];
    tokens = [];
  });

  afterEach(async () => {
    for (const socket of sockets) socket.terminate();
    await new Promise((resolve) => server.close(resolve));
    await pool.query('DELETE FROM player WHERE guest_token = ANY($1::uuid[])', [tokens]);
  });

  async function newGuest() {
    const token = await createGuest();
    tokens.push(token);
    const result = await pool.query<{ player_id: number }>(
      'SELECT player_id FROM player WHERE guest_token = $1',
      [token],
    );
    return { token, id: result.rows[0].player_id };
  }

  // 접속하고, 받은 메시지를 차례로 꺼낼 수 있는 손잡이를 돌려준다.
  async function connect(token: string) {
    const socket = new WebSocket(url, { headers: { Cookie: `other=1; farmdelve_guest=${token}` } });
    sockets.push(socket);

    const inbox: unknown[] = [];
    const waiting: ((message: unknown) => void)[] = [];
    socket.on('message', (data) => {
      const message: unknown = JSON.parse(data.toString());
      const resolve = waiting.shift();
      if (resolve) resolve(message);
      else inbox.push(message);
    });
    const closed = new Promise<number>((resolve) => socket.on('close', resolve));
    await new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });

    return {
      socket,
      closed,
      next: () => new Promise((resolve) => {
        if (inbox.length > 0) resolve(inbox.shift());
        else waiting.push(resolve);
      }),
      say: (type: string, x: number, y: number, facing: string) =>
        socket.send(JSON.stringify({ type, x, y, facing })),
    };
  }

  // 접속해서 enter까지 하고 welcome을 받는다.
  async function enter(token: string, x = 8, y = 5) {
    const client = await connect(token);
    client.say('enter', x, y, 'down');
    const welcome = await client.next();
    return { ...client, welcome };
  }

  it('refuses a connection without a guest cookie', async () => {
    const socket = new WebSocket(url);
    sockets.push(socket);
    const error = await new Promise<Error>((resolve) => socket.on('error', resolve));
    expect(error.message).toContain('401');
  });

  it('tells the newcomer who is there and tells the others who came', async () => {
    const a = await newGuest();
    const b = await newGuest();
    const first = await enter(a.token, 1, 4);
    expect(first.welcome).toEqual({ type: 'welcome', name: `Guest #${a.id}`, players: [] });

    const second = await enter(b.token, 8, 5);
    expect(second.welcome).toEqual({
      type: 'welcome',
      name: `Guest #${b.id}`,
      players: [{ id: a.id, name: `Guest #${a.id}`, x: 1, y: 4, facing: 'down' }],
    });
    expect(await first.next()).toEqual({
      type: 'joined',
      player: { id: b.id, name: `Guest #${b.id}`, x: 8, y: 5, facing: 'down' },
    });
  });

  it('shows the nickname when the player has one', async () => {
    const a = await newGuest();
    const b = await newGuest();
    const nickname = `walker ${a.id}`;
    await pool.query('UPDATE player SET nickname = $1 WHERE player_id = $2', [nickname, a.id]);

    await enter(a.token);
    const second = await enter(b.token);
    expect(second.welcome).toMatchObject({ players: [{ name: nickname }] });
  });

  it('relays a step to the others and the leave when the socket closes', async () => {
    const a = await newGuest();
    const b = await newGuest();
    const first = await enter(a.token);
    const second = await enter(b.token);
    await first.next(); // joined

    second.say('move', 9, 5, 'right');
    expect(await first.next()).toEqual({ type: 'moved', id: b.id, x: 9, y: 5, facing: 'right' });

    second.socket.close();
    expect(await first.next()).toEqual({ type: 'left', id: b.id });
  });

  it('drops broken or out-of-range messages and keeps the connection', async () => {
    const a = await newGuest();
    const b = await newGuest();
    const first = await enter(a.token);
    const second = await enter(b.token);
    await first.next(); // joined

    second.socket.send('not json');
    second.socket.send('null');
    second.say('move', 18, 5, 'right');
    second.say('move', 1.5, 5, 'right');
    second.say('move', 9, 5, 'north');
    second.say('move', 9, 6, 'down');

    // 앞의 다섯 개가 전달됐다면 이 첫 번째 메시지가 마지막 걸음이 아니다.
    expect(await first.next()).toEqual({ type: 'moved', id: b.id, x: 9, y: 6, facing: 'down' });
  });

  it('keeps one character per player: the newer connection wins', async () => {
    const a = await newGuest();
    const b = await newGuest();
    const watcher = await enter(a.token);
    const oldTab = await enter(b.token, 8, 5);
    await watcher.next(); // joined

    await enter(b.token, 2, 4);
    expect(await oldTab.closed).toBe(REPLACED_CODE);
    expect(await watcher.next()).toEqual({ type: 'left', id: b.id });
    expect(await watcher.next()).toMatchObject({ type: 'joined', player: { id: b.id, x: 2, y: 4 } });

    // 옛 연결의 close가 새 연결을 지우지 않았는지: 셋째가 들어오면 b가 명단에 있어야 한다.
    const c = await newGuest();
    const third = await enter(c.token);
    expect(third.welcome).toMatchObject({ players: [{ id: a.id }, { id: b.id, x: 2, y: 4 }] });
  });

  it('closes a connection that sends an oversized message', async () => {
    const a = await newGuest();
    const first = await enter(a.token);
    first.socket.send('x'.repeat(2000));
    // 1009는 WebSocket 표준의 "메시지가 너무 크다".
    expect(await first.closed).toBe(1009);
  });

  it('drops a connection that stopped reading instead of buffering for it', async () => {
    const stuck = await newGuest();
    const mover = await newGuest();
    const late = await newGuest();

    await enter(stuck.token);
    const moverClient = await enter(mover.token);

    // 상대가 받지 못해 서버에 쌓이는 상태를 만든다. cork하면 쓴 내용이 OS로 나가지 않고 서버 메모리에
    // 남는다. 실제로 느린 수신자를 만들면 얼마나 쌓이는지가 OS 버퍼 크기에 달려서 시험이 흔들린다.
    serverSockets[0].cork();

    // 서버가 이 연결을 끊을 때까지 기다린다. 시간으로 기다리지 않고 소켓이 닫히는 사건을 기다린다.
    const dropped = new Promise((resolve) => serverSockets[0].once('close', resolve));

    // 메시지 하나가 약 55바이트라 3000개면 상한(64 KiB)을 넘는다.
    for (let i = 0; i < 3000; i++) moverClient.say('move', 3, 3, 'up');
    await dropped;

    // 끊긴 연결은 마을에서도 빠져야 한다. 나중에 들어온 사람이 받는 명단으로 확인한다.
    const lateClient = await enter(late.token);
    const ids = (lateClient.welcome as { players: { id: number }[] }).players.map((p) => p.id);
    expect(ids).toContain(mover.id);
    expect(ids).not.toContain(stuck.id);
  });
});
