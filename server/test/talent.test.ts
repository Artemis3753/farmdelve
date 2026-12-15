// 특성 구매(buyTalent)와 특성 조회 테스트. 진짜 PostgreSQL(farmdelve_test)에 붙는다 — 이 함수가
// 지키는 약속(골드와 행이 같이 움직이고, 동시 요청이 한 줄로 선다)은 DB가 지켜 주는 것이라
// 가짜 DB로는 볼 수 없다.
//
// 케이스 번호 TL1~TL12는 2026-12-15에 J가 승인한 목록이다. 정답은 계획표의 가격·단수를 손으로
// 적는다(100/200/300/400/500골드, 필요 단수 1~5) — 쿼리와 같은 식으로 만들면 둘이 같이 틀린다.
//
// 플레이어는 테스트마다 create_player()로 새로 만든다. 시드 플레이어의 골드·단수를 고쳐 쓰면
// 다른 테스트가 그 변경을 물려받을 수 있어서다.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import pool from '../db/pool.js';
import { createApp } from '../app.js';
import { buyTalent } from '../services/talent.js';
import { getTemplates } from '../services/templates.js';
import { getPlayer } from '../services/player.js';

describe('buyTalent', () => {
  let playerId: number;
  let createdPlayerIds: number[];

  async function createPlayer(gold: number, highestTierCleared: number) {
    const made = await pool.query<{ id: number }>('SELECT create_player() AS id');
    const id = made.rows[0].id;
    createdPlayerIds.push(id);
    await pool.query(
      'UPDATE player SET gold = $2, highest_tier_cleared = $3 WHERE player_id = $1',
      [id, gold, highestTierCleared],
    );
    return id;
  }

  // effect_key로 찾는 이유: talent_template_id는 DB가 붙이는 번호라 시드 순서가 바뀌면 달라진다.
  async function talentId(effectKey: string) {
    const result = await pool.query<{ talent_template_id: number }>(
      'SELECT talent_template_id FROM talent_template WHERE effect_key = $1',
      [effectKey],
    );
    return result.rows[0].talent_template_id;
  }

  async function readGold(id = playerId) {
    const result = await pool.query<{ gold: number }>(
      'SELECT gold FROM player WHERE player_id = $1',
      [id],
    );
    return result.rows[0].gold;
  }

  async function readOwned(id = playerId) {
    const result = await pool.query<{ talent_template_id: number }>(
      'SELECT talent_template_id FROM player_talent WHERE player_id = $1 ORDER BY talent_template_id',
      [id],
    );
    return result.rows.map((row) => row.talent_template_id);
  }

  beforeEach(() => {
    createdPlayerIds = [];
  });

  // 테스트가 실패해도 실행된다. 이 테스트가 만든 플레이어를 지우면 player_talent도 같이 지워진다
  // (ON DELETE CASCADE) — 안 지워지면 FK 위반으로 여기서 드러난다.
  afterEach(async () => {
    await pool.query('DELETE FROM player WHERE player_id = ANY($1)', [createdPlayerIds]);
  });

  it('TL1: takes the price, records the talent, and returns the gold left and the owned list', async () => {
    playerId = await createPlayer(250, 1);
    const brutal = await talentId('brutal_swing_wide');

    const result = await buyTalent(playerId, brutal);

    expect(result).toEqual({ gold: 150, talents: [brutal] });
    expect(await readGold()).toBe(150);
    expect(await readOwned()).toEqual([brutal]);
  });

  it('TL2: rejects with 409 insufficient_gold and need/held, and changes nothing', async () => {
    playerId = await createPlayer(99, 1);
    const brutal = await talentId('brutal_swing_wide');

    await expect(buyTalent(playerId, brutal)).rejects.toMatchObject({
      status: 409,
      reason: 'insufficient_gold',
      details: { need: 100, held: 99 },
    });

    expect(await readGold()).toBe(99);
    expect(await readOwned()).toEqual([]);
  });

  it('TL3: rejects with 409 tier_not_cleared when the dungeon tier is not cleared, and changes nothing', async () => {
    // 골드는 넉넉하다 — 거절 이유가 단수라는 것을 분명히 하려는 것이다. 2단 특성은 1단만 깬 플레이어에게 닫혀 있다.
    playerId = await createPlayer(1000, 1);
    const whirling = await talentId('whirling_slash_wide');

    await expect(buyTalent(playerId, whirling)).rejects.toMatchObject({
      status: 409,
      reason: 'tier_not_cleared',
      details: { need: 2, cleared: 1 },
    });

    expect(await readGold()).toBe(1000);
    expect(await readOwned()).toEqual([]);
  });

  it('TL4: rejects with 409 already_owned and charges nothing the second time', async () => {
    playerId = await createPlayer(1000, 1);
    const brutal = await talentId('brutal_swing_wide');
    await buyTalent(playerId, brutal);

    await expect(buyTalent(playerId, brutal)).rejects.toMatchObject({
      status: 409,
      reason: 'already_owned',
    });

    // 첫 구매의 100만 나가 있어야 한다. 중복 거절이 차감보다 앞에 있다는 증거다.
    expect(await readGold()).toBe(900);
    expect(await readOwned()).toEqual([brutal]);
  });

  it('TL5: rejects with 404 talent_not_found for an id that does not exist', async () => {
    playerId = await createPlayer(1000, 5);

    await expect(buyTalent(playerId, 999999)).rejects.toMatchObject({
      status: 404,
      reason: 'talent_not_found',
    });

    expect(await readGold()).toBe(1000);
  });

  it('TL6: succeeds when the gold equals the price exactly, leaving 0', async () => {
    // 경계값: 검사가 `<`가 아니라 `<=`로 잘못 쓰이면 정확히 100골드인 플레이어가 막힌다.
    playerId = await createPlayer(100, 1);
    const brutal = await talentId('brutal_swing_wide');

    const result = await buyTalent(playerId, brutal);

    expect(result.gold).toBe(0);
    expect(await readOwned()).toEqual([brutal]);
  });

  // 두 요청이 같은 순간에 플레이어 행에 닿게 만든다. 그냥 동시에 부르면 두 번째가 늦게 출발해
  // 첫 번째의 커밋 뒤에 읽을 수 있고, 그러면 잠금이 없어도 통과한다. 그래서 제3의 연결이
  // 플레이어 행을 먼저 잠가 둘 다 멈춰 세운 뒤에 푼다(upgrade.test.ts와 같은 방법).
  async function runWhileBothWait<T>(start: () => Promise<T>) {
    const blocker = await pool.connect();
    let running: Promise<T>;
    try {
      await blocker.query('BEGIN');
      await blocker.query('SELECT 1 FROM player WHERE player_id = $1 FOR UPDATE', [playerId]);

      running = start();

      // 두 요청이 모두 잠금 앞에서 기다릴 때까지 본다.
      await vi.waitFor(async () => {
        const waiting = await pool.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        expect(waiting.rows[0].count).toBe(2);
      });
    } finally {
      await blocker.query('COMMIT');
      blocker.release();
    }
    return running;
  }

  it('TL7: two requests for the same talent at once succeed once and charge once', async () => {
    playerId = await createPlayer(1000, 1);
    const brutal = await talentId('brutal_swing_wide');

    const results = await runWhileBothWait(() =>
      Promise.allSettled([buyTalent(playerId, brutal), buyTalent(playerId, brutal)]),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { reason: 'already_owned' },
    });
    expect(await readGold()).toBe(900);
    expect(await readOwned()).toEqual([brutal]);
  });

  it('TL8: two different talents at once with gold for one: one succeeds, the other is insufficient_gold, gold never goes negative', async () => {
    // 1단 100 + 2단 200 = 300이 필요한데 250만 있다. 잠금이 없으면 둘 다 250을 읽고 통과해 -50이 된다.
    // (골드 CHECK >= 0이 있어 그 경우 한쪽이 FK가 아니라 제약 에러로 터지므로, reason이 insufficient_gold인지까지 본다.)
    playerId = await createPlayer(250, 2);
    const brutal = await talentId('brutal_swing_wide');
    const whirling = await talentId('whirling_slash_wide');

    const results = await runWhileBothWait(() =>
      Promise.allSettled([buyTalent(playerId, brutal), buyTalent(playerId, whirling)]),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { reason: 'insufficient_gold' },
    });
    expect(await readGold()).toBeGreaterThanOrEqual(0);
    expect(await readOwned()).toHaveLength(1);
  });

  it("TL9: another player's talent does not count as mine and is not touched by my purchase", async () => {
    playerId = await createPlayer(1000, 1);
    const otherId = await createPlayer(1000, 1);
    const brutal = await talentId('brutal_swing_wide');
    await buyTalent(otherId, brutal);

    // 남이 이미 가졌어도 나는 살 수 있다 — already_owned는 (player_id, talent)의 쌍에 대한 검사다.
    const result = await buyTalent(playerId, brutal);

    expect(result.talents).toEqual([brutal]);
    expect(await readGold(playerId)).toBe(900);
    // 남의 골드와 보유는 그대로다: 내 구매가 남의 행을 건드리지 않았다.
    expect(await readGold(otherId)).toBe(900);
    expect(await readOwned(otherId)).toEqual([brutal]);
  });
});

describe('talent lookups', () => {
  let createdPlayerIds: number[];

  beforeEach(() => {
    createdPlayerIds = [];
  });

  afterEach(async () => {
    await pool.query('DELETE FROM player WHERE player_id = ANY($1)', [createdPlayerIds]);
  });

  it('TL10: /api/templates lists the five talents with price and required tier, in tier order', async () => {
    const { talents } = await getTemplates();

    expect(talents.map(({ effectKey, tier, goldCost, requiredTierCleared }) => ({
      effectKey, tier, goldCost, requiredTierCleared,
    }))).toEqual([
      { effectKey: 'brutal_swing_wide', tier: 1, goldCost: 100, requiredTierCleared: 1 },
      { effectKey: 'whirling_slash_wide', tier: 2, goldCost: 200, requiredTierCleared: 2 },
      { effectKey: 'overhead_slam_refund', tier: 3, goldCost: 300, requiredTierCleared: 3 },
      { effectKey: 'tilling_double_rage', tier: 4, goldCost: 400, requiredTierCleared: 4 },
      { effectKey: 'spender_always_crit', tier: 5, goldCost: 500, requiredTierCleared: 5 },
    ]);
    // 클라이언트가 구매 요청에 쓸 번호도 함께 나온다.
    for (const talent of talents) {
      expect(Number.isInteger(talent.talentTemplateId)).toBe(true);
    }
  });

  it('TL11: getPlayer returns talents as an id array: empty for a new player, the bought ids after a purchase', async () => {
    const made = await pool.query<{ id: number }>('SELECT create_player() AS id');
    const id = made.rows[0].id;
    createdPlayerIds.push(id);

    expect((await getPlayer(id)).talents).toEqual([]);

    await pool.query('UPDATE player SET gold = 500, highest_tier_cleared = 1 WHERE player_id = $1', [id]);
    const brutal = await pool.query<{ talent_template_id: number }>(
      `SELECT talent_template_id FROM talent_template WHERE effect_key = 'brutal_swing_wide'`,
    );
    const brutalId = brutal.rows[0].talent_template_id;
    await buyTalent(id, brutalId);

    expect((await getPlayer(id)).talents).toEqual([brutalId]);
  });

  it('TL12: POST /api/talents/abc/buy is 404 talent_not_found, not a 500 from pg', async () => {
    const app = createApp();
    const created = await request(app).post('/api/guest');
    expect(created.status).toBe(201);

    const header: unknown = created.headers['set-cookie'];
    const line = (Array.isArray(header) ? header.map(String) : []).find((l) =>
      l.startsWith('farmdelve_guest='),
    );
    if (line === undefined) throw new Error('no guest cookie in the response');
    const cookie = line.split(';')[0];
    const token = cookie.slice('farmdelve_guest='.length);

    try {
      const res = await request(app).post('/api/talents/abc/buy').set('Cookie', cookie);

      expect(res.status).toBe(404);
      expect(res.body.reason).toBe('talent_not_found');
    } finally {
      await pool.query('DELETE FROM player WHERE guest_token = $1::uuid', [token]);
    }
  });
});
