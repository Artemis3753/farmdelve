// 장비 버리기(discardGear, DELETE /api/gear/:id)와, 버리기가 생기면서 새로 생긴
// 겹침 문제(장착 도중 장비가 사라짐)의 테스트. 진짜 PostgreSQL(farmdelve_test)에 붙는다.
// 이 함수가 기대는 약속 둘 — "장착 중인 장비는 FK가 지워지지 않게 막는다", "남의
// 장비는 내 player_id 조건에 걸려 안 지워진다" — 은 DB가 지켜 주는 것이라 가짜 DB로는
// 확인할 수 없어서다.
//
// 케이스 번호 D1~D6은 2026-12-15에 J가 승인한 목록이다.
//
// 플레이어는 테스트마다 create_player()로 새로 만든다. 새 플레이어는 장착 5개 + 가방
// 2개(+3)를 갖고 시작하므로 "가방 장비"와 "장착 장비"를 둘 다 바로 쓸 수 있고, seed
// 플레이어의 장비를 건드리지 않는다.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import pool from '../db/pool.js';
import { createApp } from '../app.js';
import { discardGear } from '../services/discard.js';
import { equipGear } from '../services/equip.js';

describe('discard gear', () => {
  // 이 파일이 만든 플레이어. afterEach가 한 줄로 지운다(CASCADE로 장비·칸까지).
  let createdPlayerIds: number[];
  // HTTP 테스트가 만든 게스트의 토큰. 위와 같은 이유로 afterEach가 지운다.
  let createdTokens: string[];

  beforeEach(() => {
    createdPlayerIds = [];
    createdTokens = [];
  });

  afterEach(async () => {
    // D6이 바꿔 둔 pool.query를 되돌린다. 테스트가 중간에 실패해도 여기는 돈다.
    vi.restoreAllMocks();
    await pool.query('DELETE FROM player WHERE player_id = ANY($1)', [createdPlayerIds]);
    await pool.query('DELETE FROM player WHERE guest_token = ANY($1::uuid[])', [createdTokens]);
  });

  async function createPlayer() {
    const result = await pool.query<{ player_id: number }>(
      'SELECT create_player() AS player_id',
    );
    const playerId = result.rows[0].player_id;
    createdPlayerIds.push(playerId);
    return playerId;
  }

  // 가방 장비 = 이 플레이어의 장비 중 어느 칸에도 들어 있지 않은 것.
  async function bagGearIds(playerId: number) {
    const result = await pool.query<{ gear_instance_id: number }>(
      `SELECT gear_instance_id FROM gear_instance
        WHERE player_id = $1
          AND gear_instance_id NOT IN (
            SELECT gear_instance_id FROM player_gear_slot
             WHERE player_id = $1 AND gear_instance_id IS NOT NULL)
        ORDER BY gear_instance_id`,
      [playerId],
    );
    return result.rows.map((row) => row.gear_instance_id);
  }

  async function equippedWeaponId(playerId: number) {
    const result = await pool.query<{ gear_instance_id: number }>(
      `SELECT gear_instance_id FROM player_gear_slot
        WHERE player_id = $1 AND slot = 'weapon'`,
      [playerId],
    );
    return result.rows[0].gear_instance_id;
  }

  async function gearExists(gearInstanceId: number) {
    const result = await pool.query(
      'SELECT 1 FROM gear_instance WHERE gear_instance_id = $1',
      [gearInstanceId],
    );
    return result.rowCount === 1;
  }

  async function countGear(playerId: number) {
    const result = await pool.query<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM gear_instance WHERE player_id = $1',
      [playerId],
    );
    return result.rows[0].n;
  }

  // POST /api/guest로 게스트를 만들고 다음 요청에 실을 Cookie 헤더 값을 돌려준다.
  // guest.http.test.ts의 같은 이름 도우미와 모양이 같지만, 그쪽은 파일 안에 있어서
  // 나눠 쓰지 않고 이 파일에 필요한 만큼만 다시 적었다.
  async function newGuestCookie(app: ReturnType<typeof createApp>) {
    const res = await request(app).post('/api/guest');
    expect(res.status).toBe(201);
    const header: unknown = res.headers['set-cookie'];
    const lines = Array.isArray(header) ? header.map(String) : [];
    const line = lines.find((l) => l.startsWith('farmdelve_guest='));
    if (line === undefined) throw new Error('no guest cookie in the response');
    const cookie = line.split(';')[0];
    createdTokens.push(cookie.slice('farmdelve_guest='.length));
    return cookie;
  }

  async function playerIdOfCookie(cookie: string) {
    const result = await pool.query<{ player_id: number }>(
      'SELECT player_id FROM player WHERE guest_token = $1',
      [cookie.slice('farmdelve_guest='.length)],
    );
    return result.rows[0].player_id;
  }

  it('D1: DELETE on a bag gear answers 200 with its id, and the row is gone', async () => {
    const app = createApp();
    const cookie = await newGuestCookie(app);
    const playerId = await playerIdOfCookie(cookie);
    const [bagGearId] = await bagGearIds(playerId);
    const gearBefore = await countGear(playerId);

    const res = await request(app).delete(`/api/gear/${bagGearId}`).set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ gearInstanceId: bagGearId });
    expect(await gearExists(bagGearId)).toBe(false);
    // 그 한 개만 사라져야 한다. 조건이 느슨해 다른 장비까지 지우는 버그를 잡는다.
    expect(await countGear(playerId)).toBe(gearBefore - 1);
  });

  it('D2: an equipped gear is 409 gear_equipped and stays', async () => {
    const playerId = await createPlayer();
    const weaponId = await equippedWeaponId(playerId);

    await expect(discardGear(playerId, weaponId)).rejects.toMatchObject({
      status: 409,
      reason: 'gear_equipped',
    });

    expect(await gearExists(weaponId)).toBe(true);
    // 칸도 그대로여야 한다. 지우다 실패했는데 칸만 비는 버그를 잡는다.
    expect(await equippedWeaponId(playerId)).toBe(weaponId);
  });

  it('D3: an id nobody has is 404 gear_not_found', async () => {
    const playerId = await createPlayer();

    // INTEGER의 최댓값. 실제 번호와 겹칠 일이 없다.
    await expect(discardGear(playerId, 2147483647)).rejects.toMatchObject({
      status: 404,
      reason: 'gear_not_found',
    });
  });

  it("D4: someone else's gear is 404 gear_not_found and stays", async () => {
    const playerId = await createPlayer();
    const otherId = await createPlayer();
    const [othersBagGearId] = await bagGearIds(otherId);

    // 남의 것과 없는 것이 같은 응답이어야 id가 있는지 새지 않는다(D3과 같은 모양).
    await expect(discardGear(playerId, othersBagGearId)).rejects.toMatchObject({
      status: 404,
      reason: 'gear_not_found',
    });

    expect(await gearExists(othersBagGearId)).toBe(true);
  });

  it('D5: a non-numeric id is 404 gear_not_found, not a 500 from the database', async () => {
    const app = createApp();
    const cookie = await newGuestCookie(app);

    const res = await request(app).delete('/api/gear/abc').set('Cookie', cookie);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ reason: 'gear_not_found' });
  });

  it('D6: equipGear answers 404 gear_not_found when the gear is discarded between its SELECT and UPDATE', async () => {
    const playerId = await createPlayer();
    const [bagGearId] = await bagGearIds(playerId);

    // 진짜 동시 요청은 재현이 불안정하다. 대신 equipGear가 UPDATE를 보내려는 순간에
    // 그 장비를 먼저 지워서, DB가 진짜 FK 위반(23503)을 내게 만든다. 에러를 가짜로
    // 만들지 않고 DB가 내게 하는 쪽이라, 에러 코드를 잘못 기억해도 이 테스트가 잡는다.
    const realQuery = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
    vi.spyOn(pool, 'query').mockImplementation(((sql: unknown, ...rest: unknown[]) => {
      if (typeof sql === 'string' && sql.includes('UPDATE player_gear_slot')) {
        return realQuery('DELETE FROM gear_instance WHERE gear_instance_id = $1', [bagGearId]).then(
          () => realQuery(sql, ...rest),
        );
      }
      return realQuery(sql, ...rest);
    }) as unknown as typeof pool.query);

    await expect(equipGear(playerId, bagGearId)).rejects.toMatchObject({
      status: 404,
      reason: 'gear_not_found',
    });
  });
});
