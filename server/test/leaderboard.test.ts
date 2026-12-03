// 리더보드(getLeaderboard)와 닉네임(setNickname) 테스트. dungeon.test.ts와 같은 이유로 진짜
// PostgreSQL(farmdelve_test)에 붙는다 — 지키려는 약속(개인 최고 기록, 시간 안 판정, 순위)이 전부
// SQL 쿼리 안에 있어서 가짜 DB로는 확인할 수 없다.
//
// 리더보드는 모든 플레이어의 기록을 읽는다. 그래서 이 파일은 "테스트 DB에 내가 만든 것 말고는
// 클리어 기록이 없다"에 기댄다. 다른 테스트 파일도 만든 플레이어를 지우고 끝나고(CASCADE로 런까지),
// 파일은 하나씩 차례로 돈다(vitest.config.js의 fileParallelism: false). 남은 기록이 있으면
// beforeEach가 먼저 멈춰서, 순위 숫자가 엉뚱하게 틀리는 대신 원인을 바로 말해 준다.
//
// 런은 dungeon.test.ts처럼 직접 INSERT한다. 소요 시간을 초 단위로 정확히 만들려면 시작·끝 시각을
// 둘 다 정해야 하는데, enterDungeon·completeDungeon은 둘 다 now()를 찍는다.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import pool from '../db/pool.js';
import { getLeaderboard } from '../services/leaderboard.js';
import { setNickname } from '../services/player.js';
import { createApp } from '../app.js';

let createdPlayerIds: number[];

async function createPlayer() {
  const result = await pool.query<{ player_id: number }>(
    'INSERT INTO player DEFAULT VALUES RETURNING player_id',
  );
  createdPlayerIds.push(result.rows[0].player_id);
  return result.rows[0].player_id;
}

// 끝난 런 하나. seconds만큼 걸린 런을 만든다 — 끝은 지금, 시작은 그만큼 전.
// 제한 시간은 시드에서 1~4단 5분(300초), 5~8단 6분, 9~10단 7분이다.
async function createRun(
  playerId: number,
  seconds: number,
  { tier = 1, status = 'cleared' }: { tier?: number; status?: string } = {},
) {
  await pool.query(
    `INSERT INTO dungeon_run (player_id, dungeon_template_id, tier, status, start_time, end_time)
     VALUES ($1, (SELECT dungeon_template_id FROM dungeon_template LIMIT 1), $2, $3,
             now() - make_interval(secs => $4), now())`,
    [playerId, tier, status, seconds],
  );
}

async function readNickname(playerId: number) {
  const result = await pool.query<{ nickname: string | null }>(
    'SELECT nickname FROM player WHERE player_id = $1',
    [playerId],
  );
  return result.rows[0].nickname;
}

beforeEach(async () => {
  createdPlayerIds = [];

  const leftover = await pool.query("SELECT 1 FROM dungeon_run WHERE status = 'cleared' LIMIT 1");
  if (leftover.rowCount !== 0) {
    throw new Error('farmdelve_test에 이미 클리어 기록이 있다. 다른 테스트가 지우지 않고 끝났거나 DB를 리셋해야 한다.');
  }
});

afterEach(async () => {
  await pool.query('DELETE FROM player WHERE player_id = ANY($1)', [createdPlayerIds]);
});

describe('getLeaderboard', () => {
  it('LB1: a player with several clears appears once, with their fastest time', async () => {
    const playerId = await createPlayer();
    await createRun(playerId, 120);
    await createRun(playerId, 90);
    await createRun(playerId, 150);

    const board = await getLeaderboard(playerId);

    expect(board.top).toEqual([{ rank: 1, name: `Guest #${playerId}`, bestTier: 1, seconds: 90, isYou: true }]);
    expect(board.you).toEqual({ rank: 1, bestTier: 1, seconds: 90 });
  });

  it('LB2: failed and overtime runs do not count', async () => {
    const playerId = await createPlayer();
    await createRun(playerId, 60, { status: 'failed' });
    await createRun(playerId, 301); // 1단 제한 300초를 1초 넘긴 클리어
    await createRun(playerId, 361, { tier: 5 }); // 5단 제한 360초를 1초 넘긴 클리어

    const board = await getLeaderboard(playerId);

    expect(board.top).toEqual([]);
    expect(board.you).toBeNull();
  });

  it('LB3: a clear exactly at the time limit counts (same boundary as completeDungeon)', async () => {
    const playerId = await createPlayer();
    await createRun(playerId, 300);

    const board = await getLeaderboard(playerId);

    expect(board.you).toEqual({ rank: 1, bestTier: 1, seconds: 300 });
  });

  it('LB4: top is the 10 fastest players in order; the 11th is left out', async () => {
    // 100초, 101초, ... 110초. 만든 순서와 순위가 같도록 짧은 쪽부터 만든다.
    const ids: number[] = [];
    for (let i = 0; i < 11; i++) {
      const id = await createPlayer();
      await createRun(id, 100 + i);
      ids.push(id);
    }

    const board = await getLeaderboard(ids[0]);

    expect(board.top.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(board.top.map((row) => row.seconds)).toEqual([100, 101, 102, 103, 104, 105, 106, 107, 108, 109]);
    expect(board.top.map((row) => row.isYou)).toEqual([true, false, false, false, false, false, false, false, false, false]);
  });

  it('LB5: a player outside the top 10 still gets their own rank in you', async () => {
    const ids: number[] = [];
    for (let i = 0; i < 11; i++) {
      const id = await createPlayer();
      await createRun(id, 100 + i);
      ids.push(id);
    }

    const board = await getLeaderboard(ids[10]);

    expect(board.top).toHaveLength(10);
    expect(board.top.some((row) => row.isYou)).toBe(false);
    expect(board.you).toEqual({ rank: 11, bestTier: 1, seconds: 110 });
  });

  it('LB6: a player with no clear gets you = null and is never marked isYou', async () => {
    const other = await createPlayer();
    await createRun(other, 100);
    const viewer = await createPlayer();

    const board = await getLeaderboard(viewer);

    expect(board.top).toEqual([{ rank: 1, name: `Guest #${other}`, bestTier: 1, seconds: 100, isYou: false }]);
    expect(board.you).toBeNull();
  });

  it('LB7: equal times share a rank, and the next rank skips', async () => {
    const a = await createPlayer();
    const b = await createPlayer();
    const c = await createPlayer();
    await createRun(a, 100);
    await createRun(b, 100);
    await createRun(c, 120);

    const board = await getLeaderboard(a);

    expect(board.top.map((row) => row.rank)).toEqual([1, 1, 3]);
  });

  it('LB8: a nickname replaces the Guest name', async () => {
    const playerId = await createPlayer();
    await createRun(playerId, 100);
    await setNickname(playerId, 'Farmer');

    const board = await getLeaderboard(playerId);

    expect(board.top[0].name).toBe('Farmer');
  });

  it('LB9: a higher tier ranks above a faster clear of a lower tier', async () => {
    const fastLow = await createPlayer();
    const slowHigh = await createPlayer();
    await createRun(fastLow, 60);
    await createRun(slowHigh, 250, { tier: 3 });

    const board = await getLeaderboard(fastLow);

    expect(board.top.map((row) => [row.rank, row.bestTier, row.seconds])).toEqual([
      [1, 3, 250],
      [2, 1, 60],
    ]);
  });

  it("LB10: a player's row is their highest tier with that tier's fastest time, not their fastest run", async () => {
    // GROUP BY + MIN이었다면 단수 2에 1단의 60초가 붙는다.
    const playerId = await createPlayer();
    await createRun(playerId, 60);
    await createRun(playerId, 200, { tier: 2 });
    await createRun(playerId, 180, { tier: 2 });

    const board = await getLeaderboard(playerId);

    expect(board.top).toHaveLength(1);
    expect(board.you).toEqual({ rank: 1, bestTier: 2, seconds: 180 });
  });
});

describe('setNickname', () => {
  it('NK1: saves the nickname with surrounding spaces trimmed and returns the saved value', async () => {
    const playerId = await createPlayer();

    const result = await setNickname(playerId, '  Bob the Farmer  ');

    expect(result).toEqual({ nickname: 'Bob the Farmer' });
    expect(await readNickname(playerId)).toBe('Bob the Farmer');
  });

  it('NK2: accepts Korean, and decomposed Korean (NFD) is stored composed (NFC)', async () => {
    const playerId = await createPlayer();
    // '농부'를 자모 조각으로 쪼갠 문자열. 화면에는 같은 글자로 보이지만 코드 포인트가 다르다.
    const decomposed = '농부'.normalize('NFD');
    expect(decomposed).not.toBe('농부');

    const result = await setNickname(playerId, decomposed);

    expect(result).toEqual({ nickname: '농부' });
    expect(await readNickname(playerId)).toBe('농부');
  });

  it.each([
    ['too short', 'a'],
    ['too long (17)', 'a'.repeat(17)],
    ['only spaces', '    '],
    ['an emoji', 'Bob🌾'],
    ['lone Korean jamo', 'ㅋㅋㅋ'],
    ['a symbol outside the list', 'Bob!'],
  ])('NK3: rejects %s as invalid_nickname and keeps the old name', async (_label, nickname) => {
    const playerId = await createPlayer();
    await setNickname(playerId, 'Before');

    await expect(setNickname(playerId, nickname)).rejects.toMatchObject({
      status: 400,
      reason: 'invalid_nickname',
    });
    expect(await readNickname(playerId)).toBe('Before');
  });

  it('NK4: accepts exactly 2 and exactly 16 characters', async () => {
    const playerId = await createPlayer();

    await expect(setNickname(playerId, 'ab')).resolves.toEqual({ nickname: 'ab' });
    await expect(setNickname(playerId, 'a'.repeat(16))).resolves.toEqual({ nickname: 'a'.repeat(16) });
  });

  it('NK5: rejects English profanity, including a disguised spelling, as profane_nickname', async () => {
    const playerId = await createPlayer();

    await expect(setNickname(playerId, 'fuck')).rejects.toMatchObject({ status: 400, reason: 'profane_nickname' });
    await expect(setNickname(playerId, 'FuCk_farmer')).rejects.toMatchObject({ reason: 'profane_nickname' });
    expect(await readNickname(playerId)).toBeNull();
  });

  it('NK6: an unknown player is 404 player_not_found', async () => {
    await expect(setNickname(-1, 'Nobody')).rejects.toMatchObject({ status: 404, reason: 'player_not_found' });
  });

  it('NK7: the DB CHECK refuses a bad nickname written without setNickname', async () => {
    const playerId = await createPlayer();

    // 23514 = check_violation. 서비스를 거치지 않은 쓰기를 DB가 막는지 본다.
    await expect(
      pool.query('UPDATE player SET nickname = $2 WHERE player_id = $1', [playerId, ' padded']),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query('UPDATE player SET nickname = $2 WHERE player_id = $1', [playerId, 'ㅋㅋ']),
    ).rejects.toMatchObject({ code: '23514' });
  });
});

describe('leaderboard HTTP', () => {
  it('LH1: both routes sit behind the guest checkpoint (401 without a cookie)', async () => {
    const app = createApp();

    expect((await request(app).get('/api/leaderboard')).status).toBe(401);
    expect((await request(app).put('/api/player/nickname').send({ nickname: 'Bob' })).status).toBe(401);
  });

  it('LH2: a nickname that is not a string is 400 invalid_body', async () => {
    const app = createApp();
    const playerId = await createPlayer();
    const token = await pool.query<{ guest_token: string }>(
      'SELECT guest_token FROM player WHERE player_id = $1',
      [playerId],
    );
    const cookie = `farmdelve_guest=${token.rows[0].guest_token}`;

    const res = await request(app).put('/api/player/nickname').set('Cookie', cookie).send({ nickname: 42 });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ reason: 'invalid_body' });
  });
});
