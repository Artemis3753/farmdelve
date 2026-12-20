// 특성 포인트 구매(buyTalentPoint)와 배분 저장(setTalents) 테스트. 진짜 PostgreSQL(farmdelve_test)에 붙는다 —
// 이 함수들이 지키는 약속(골드·작물·포인트가 같이 움직이고, 동시 요청이 한 줄로 선다)은 DB가 지켜 주는 것이라
// 가짜 DB로는 볼 수 없다.
//
// 정답은 가격표를 손으로 적는다(n번째 포인트: 골드 100×n, 작물 셋 각 3×n, 2n단 클리어) — 쿼리와 같은 식으로
// 만들면 둘이 같이 틀린다.
//
// 플레이어는 테스트마다 create_player()로 새로 만든다. 시드 플레이어를 고쳐 쓰면 다른 테스트가 그 변경을
// 물려받을 수 있어서다.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import pool from '../db/pool.js';
import { createApp } from '../app.js';
import { buyTalentPoint, setTalents } from '../services/talent.js';
import { getTemplates } from '../services/templates.js';
import { getPlayer } from '../services/player.js';

let createdPlayerIds: number[];
let playerId: number;

async function createPlayer(
  { gold = 0, tier = 0, points = 0, wheat = 0, potato = 0, chili = 0 } = {},
) {
  const made = await pool.query<{ id: number }>('SELECT create_player() AS id');
  const id = made.rows[0].id;
  createdPlayerIds.push(id);
  await pool.query(
    'UPDATE player SET gold = $2, highest_tier_cleared = $3, talent_points = $4 WHERE player_id = $1',
    [id, gold, tier, points],
  );
  for (const [name, amount] of [['Wheat', wheat], ['Potato', potato], ['Chili Pepper', chili]] as const) {
    if (amount === 0) continue;
    await pool.query(
      `INSERT INTO player_stack (player_id, stack_template_id, amount)
       SELECT $1, stack_template_id, $3 FROM stack_template WHERE name = $2
       ON CONFLICT (player_id, stack_template_id) DO UPDATE SET amount = $3`,
      [id, name, amount],
    );
  }
  return id;
}

// effect_key로 찾는 이유: talent_template_id는 DB가 붙이는 번호라 시드 순서가 바뀌면 달라진다.
async function talentIds(...effectKeys: string[]) {
  const result = await pool.query<{ talent_template_id: number; effect_key: string }>(
    'SELECT talent_template_id, effect_key FROM talent_template WHERE effect_key = ANY($1)',
    [effectKeys],
  );
  return effectKeys.map((key) => result.rows.find((row) => row.effect_key === key)!.talent_template_id);
}

async function readPlayer(id = playerId) {
  const player = await pool.query<{ gold: number; talent_points: number }>(
    'SELECT gold, talent_points FROM player WHERE player_id = $1',
    [id],
  );
  const crops = await pool.query<{ name: string; amount: number }>(
    `SELECT t.name, s.amount FROM player_stack s JOIN stack_template t USING (stack_template_id)
      WHERE s.player_id = $1 AND t.name IN ('Wheat', 'Potato', 'Chili Pepper')`,
    [id],
  );
  const held = Object.fromEntries(crops.rows.map((row) => [row.name, row.amount]));
  return {
    gold: player.rows[0].gold,
    points: player.rows[0].talent_points,
    wheat: held.Wheat ?? 0,
    potato: held.Potato ?? 0,
    chili: held['Chili Pepper'] ?? 0,
  };
}

async function readSelected(id = playerId) {
  const result = await pool.query<{ talent_template_id: number }>(
    'SELECT talent_template_id FROM player_talent WHERE player_id = $1 ORDER BY talent_template_id',
    [id],
  );
  return result.rows.map((row) => row.talent_template_id);
}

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

beforeEach(() => {
  createdPlayerIds = [];
});

// 테스트가 실패해도 실행된다. 플레이어를 지우면 player_talent도 같이 지워진다(ON DELETE CASCADE).
afterEach(async () => {
  await pool.query('DELETE FROM player WHERE player_id = ANY($1)', [createdPlayerIds]);
});

describe('buyTalentPoint', () => {
  const RICH = { gold: 10000, tier: 20, wheat: 99, potato: 99, chili: 99 };

  it('TP1: takes the gold and the three crops, adds one point and returns what is left', async () => {
    playerId = await createPlayer({ gold: 250, tier: 2, wheat: 5, potato: 5, chili: 5 });

    const result = await buyTalentPoint(playerId);

    expect(result.gold).toBe(150);
    expect(result.talentPoints).toBe(1);
    expect(result.stacks.map((stack) => stack.amount)).toEqual([2, 2, 2]);
    expect(await readPlayer()).toEqual({ gold: 150, points: 1, wheat: 2, potato: 2, chili: 2 });
  });

  it('TP2: the price grows with the point number', async () => {
    playerId = await createPlayer({ ...RICH, points: 3 });

    await buyTalentPoint(playerId);

    expect(await readPlayer()).toEqual({ gold: 9600, points: 4, wheat: 87, potato: 87, chili: 87 });
  });

  it('TP3: one crop short rejects with insufficient_materials and spends nothing, not even the other crops', async () => {
    playerId = await createPlayer({ gold: 250, tier: 2, wheat: 5, potato: 5, chili: 2 });

    await expect(buyTalentPoint(playerId)).rejects.toMatchObject({
      status: 409,
      reason: 'insufficient_materials',
      details: { need: 3, held: 2 },
    });

    expect(await readPlayer()).toEqual({ gold: 250, points: 0, wheat: 5, potato: 5, chili: 2 });
  });

  it('TP4: rejects with insufficient_gold and changes nothing', async () => {
    playerId = await createPlayer({ gold: 99, tier: 2, wheat: 5, potato: 5, chili: 5 });

    await expect(buyTalentPoint(playerId)).rejects.toMatchObject({
      status: 409,
      reason: 'insufficient_gold',
      details: { need: 100, held: 99 },
    });

    expect(await readPlayer()).toEqual({ gold: 99, points: 0, wheat: 5, potato: 5, chili: 5 });
  });

  it('TP5: rejects with tier_not_cleared and changes nothing', async () => {
    playerId = await createPlayer({ ...RICH, tier: 3, points: 1 });

    await expect(buyTalentPoint(playerId)).rejects.toMatchObject({
      status: 409,
      reason: 'tier_not_cleared',
      details: { need: 4, cleared: 3 },
    });

    expect((await readPlayer()).points).toBe(1);
  });

  it('TP6: the eleventh point is max_points', async () => {
    playerId = await createPlayer({ ...RICH, points: 10 });

    await expect(buyTalentPoint(playerId)).rejects.toMatchObject({ status: 409, reason: 'max_points' });

    expect((await readPlayer()).gold).toBe(10000);
  });

  it('TP7: two requests at once with money for one point buy one point', async () => {
    playerId = await createPlayer({ gold: 100, tier: 20, wheat: 99, potato: 99, chili: 99 });

    const results = await runWhileBothWait(() =>
      Promise.allSettled([buyTalentPoint(playerId), buyTalentPoint(playerId)]),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await readPlayer()).toEqual({ gold: 0, points: 1, wheat: 96, potato: 96, chili: 96 });
  });
});

describe('setTalents', () => {
  it('TS1: saves the list when the costs fit the points exactly', async () => {
    playerId = await createPlayer({ points: 4 });
    const ids = await talentIds('rage_cheap_slam', 'pickup_rage');

    const result = await setTalents(playerId, ids);

    const sorted = [...ids].sort((a, b) => a - b);
    expect(result).toEqual({ talents: sorted });
    expect(await readSelected()).toEqual(sorted);
  });

  it('TS2: replaces the old list, and an empty list clears it', async () => {
    playerId = await createPlayer({ points: 3 });
    const [first, second] = await talentIds('thrust_execute', 'bleed_spread');

    await setTalents(playerId, [first]);
    await setTalents(playerId, [second]);
    expect(await readSelected()).toEqual([second]);

    await setTalents(playerId, []);
    expect(await readSelected()).toEqual([]);
  });

  it('TS3: a list costing more than the points is not_enough_points and the old list stays', async () => {
    playerId = await createPlayer({ points: 3 });
    const [kept, a, b] = await talentIds('thrust_execute', 'bleed_spread', 'pickup_rage');
    await setTalents(playerId, [kept]);

    await expect(setTalents(playerId, [a, b])).rejects.toMatchObject({
      status: 409,
      reason: 'not_enough_points',
      details: { need: 4, held: 3 },
    });

    expect(await readSelected()).toEqual([kept]);
  });

  it('TS4: an id that does not exist is talent_not_found', async () => {
    playerId = await createPlayer({ points: 10 });

    await expect(setTalents(playerId, [999999])).rejects.toMatchObject({ status: 404, reason: 'talent_not_found' });
  });

  it('TS5: two saves at once end as one of the two lists, never both', async () => {
    playerId = await createPlayer({ points: 3 });
    const [a, b] = await talentIds('rage_cheap_slam', 'bleed_spread');

    await runWhileBothWait(() => Promise.allSettled([setTalents(playerId, [a]), setTalents(playerId, [b])]));

    expect(await readSelected()).toHaveLength(1);
  });
});

describe('talent lookups', () => {
  it('TL1: /api/templates lists twelve talents, three branches of costs 1, 1, 2, 3', async () => {
    const { talents, talentPoints, talentPointCrops } = await getTemplates();

    expect(talents).toHaveLength(12);
    for (const branch of ['single', 'area', 'survival']) {
      expect(talents.filter((t) => t.branch === branch).map((t) => t.pointCost)).toEqual([1, 1, 2, 3]);
    }
    expect(talentPoints).toHaveLength(10);
    expect(talentPoints[9]).toEqual({ pointNumber: 10, goldCost: 1000, cropAmount: 30, requiredTierCleared: 20 });
    expect(talentPointCrops).toHaveLength(3);
  });

  it('TL2: getPlayer gives the bought points and the selected ids', async () => {
    playerId = await createPlayer({ points: 2 });
    expect(await getPlayer(playerId)).toMatchObject({ talentPoints: 2, talents: [] });

    const [id] = await talentIds('spin_momentum');
    await setTalents(playerId, [id]);

    expect((await getPlayer(playerId)).talents).toEqual([id]);
  });

  it('TL3: PUT /api/talents rejects a body that is not a list of distinct integers', async () => {
    const app = createApp();
    const created = await request(app).post('/api/guest');
    const header: unknown = created.headers['set-cookie'];
    const line = (Array.isArray(header) ? header.map(String) : []).find((l) => l.startsWith('farmdelve_guest='));
    if (line === undefined) throw new Error('no guest cookie in the response');
    const cookie = line.split(';')[0];
    const token = cookie.slice('farmdelve_guest='.length);

    try {
      for (const talentTemplateIds of [undefined, 'abc', [1.5], ['1'], [1, 1]]) {
        const res = await request(app).put('/api/talents').set('Cookie', cookie).send({ talentTemplateIds });
        expect(res.status).toBe(400);
        expect(res.body.reason).toBe('invalid_body');
      }
    } finally {
      await pool.query('DELETE FROM player WHERE guest_token = $1::uuid', [token]);
    }
  });
});
