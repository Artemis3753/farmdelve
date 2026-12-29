// attemptUpgrade 테스트. 진짜 PostgreSQL(farmdelve_test)에 붙어서 돈다. pg를 가짜로
// 바꾸지 않은 이유: 이 함수가 지키는 약속(재료는 롤백되지 않고, 장비 행은 잠긴다)은
// DB가 지켜 주는 것이라, 가짜 DB로는 그 약속이 지켜지는지 확인할 수 없다.
//
// 올바른 DB에 붙었는지는 setup.ts가 매 파일 시작 전에 확인한다.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import pool from '../db/pool.js';
import { createApp } from '../app.js';
import { attemptUpgrade } from '../services/upgrade.js';

// 가방 한 줄의 모양. readStacks의 쿼리 결과와 스냅샷 변수 두 곳이 같은 모양을
// 써서 이름을 붙였다. 한 곳에서만 쓰였다면 쿼리 옆에 바로 적었을 것이다.
type StackRow = { stack_template_id: number; amount: number };

describe('attemptUpgrade', () => {
  // beforeEach에서 채우고 it에서 읽는다. 서로 다른 함수라 바깥에 선언해야 같이 본다.
  //
  // 처음엔 비어 있다가 beforeEach가 채우므로 선언할 때 값을 줄 수 없다. 그래서
  // 타입을 직접 적는다 — 값이 없으면 TS가 추론할 재료도 없다.
  let playerId: number;
  let createdGearIds: number[];
  let createdPlayerIds: number[];
  let stacksSnapshot: StackRow[];
  let goldSnapshot: number;

  // 가방 전체를 "재료 번호 순"으로 읽는다. ORDER BY가 없으면 DB는 행 순서를 보장하지
  // 않아서, 내용이 같아도 순서만 달라 toEqual이 실패할 수 있다.
  async function readStacks() {
    const result = await pool.query<StackRow>(
      `SELECT stack_template_id, amount FROM player_stack
        WHERE player_id = $1
        ORDER BY stack_template_id`,
      [playerId],
    );
    return result.rows;
  }

  async function readUpgradeLevel(gearInstanceId: number) {
    const result = await pool.query<{ upgrade_level: number }>(
      'SELECT upgrade_level FROM gear_instance WHERE gear_instance_id = $1',
      [gearInstanceId],
    );
    return result.rows[0].upgrade_level;
  }

  async function readGold() {
    const result = await pool.query<{ gold: number }>(
      'SELECT gold FROM player WHERE player_id = $1',
      [playerId],
    );
    return result.rows[0].gold;
  }

  async function setGold(gold: number) {
    await pool.query('UPDATE player SET gold = $2 WHERE player_id = $1', [playerId, gold]);
  }

  // 지정한 단계의 장비를 새로 만든다. 시드에는 +10이 없고(가장 높은 게 +3), 시드 행을
  // 고쳐 쓰면 다른 테스트가 그 변경을 물려받을 수 있어서다. gear_instance_id는 DB가
  // 붙여 주는 번호라 RETURNING으로 돌려받는다. 장착 칸에는 넣지 않으므로 이 행은
  // "가방에 있는 장비"이고, 지울 때 FK에 걸리지 않는다.
  //
  // VALUES를 쓴 이유: INSERT ... SELECT의 SELECT 목록에서는 $2 같은 자리표시자의
  // 타입을 DB가 열 타입으로 정해 주지 않아 오류가 날 수 있다.
  //
  // ownerId를 생략하면 시드 플레이어의 장비가 된다. "남의 장비" 테스트만 다른
  // 플레이어 번호를 넘긴다.
  //
  // ownerId에 타입을 적지 않은 이유: 기본값 playerId가 number라 TS가 거기서
  // 추론한다.
  async function createGear(upgradeLevel: number, ownerId = playerId) {
    const result = await pool.query<{ gear_instance_id: number }>(
      `INSERT INTO gear_instance (gear_template_id, player_id, upgrade_level)
       VALUES ((SELECT gear_template_id FROM gear_template WHERE name = $1), $2, $3)
       RETURNING gear_instance_id`,
      ['Solid Scythe', ownerId, upgradeLevel],
    );
    const gearInstanceId = result.rows[0].gear_instance_id;
    createdGearIds.push(gearInstanceId);
    return gearInstanceId;
  }

  // 시드에는 플레이어가 한 명뿐이라 "남"을 직접 만든다. player의 모든 컬럼에 기본값이
  // 있어서 DEFAULT VALUES로 충분하다. player_id는 DB가 붙여 주는 번호라 RETURNING으로
  // 돌려받고, afterEach가 지울 수 있게 기록해 둔다.
  async function createOtherPlayer() {
    const result = await pool.query<{ player_id: number }>(
      'INSERT INTO player DEFAULT VALUES RETURNING player_id',
    );
    const otherPlayerId = result.rows[0].player_id;
    createdPlayerIds.push(otherPlayerId);
    return otherPlayerId;
  }

  beforeEach(async () => {
    const player = await pool.query<{ player_id: number }>('SELECT player_id FROM player');
    playerId = player.rows[0].player_id;
    createdGearIds = [];
    createdPlayerIds = [];

    // 어떤 테스트는 재료를 지우거나(롤백 테스트) 실제로 태운다(실패 롤 테스트).
    // 시작 상태를 찍어 두었다가 afterEach에서 그대로 되돌린다.
    stacksSnapshot = await readStacks();

    // 시드 플레이어는 골드가 0이라 그대로면 모든 강화가 거부된다. 넉넉히 넣고 끝나면 되돌린다.
    goldSnapshot = await readGold();
    await setGold(1000);

    // 시작 지급량은 밸런스라 바뀐다. 강화 테스트가 거기에 기대지 않게 문장(1~3번)과 정제 재료(4번)를 직접 넣는다.
    await pool.query(
      `INSERT INTO player_stack (player_id, stack_template_id, amount)
       VALUES ($1, 1, 20), ($1, 2, 20), ($1, 3, 20), ($1, 4, 40)
       ON CONFLICT (player_id, stack_template_id) DO UPDATE SET amount = EXCLUDED.amount`,
      [playerId],
    );
  });

  // 테스트가 실패해도 실행된다. 이 테스트가 만든 것은 이 테스트가 치운다.
  afterEach(async () => {
    // vi.spyOn으로 바꿔 둔 Math.random을 원래대로 돌린다. 안 돌리면 다음 테스트도
    // 가짜 난수로 돌게 된다.
    vi.restoreAllMocks();
    await setGold(goldSnapshot);

    await pool.query('DELETE FROM gear_instance WHERE gear_instance_id = ANY($1)', [
      createdGearIds,
    ]);

    // 플레이어는 반드시 장비보다 나중에 지운다. gear_instance가 player를 참조하므로
    // 순서가 거꾸로면 FK 위반이다.
    await pool.query('DELETE FROM player WHERE player_id = ANY($1)', [createdPlayerIds]);

    // 가방은 통째로 지우고 스냅샷대로 다시 채운다. 테스트가 어떤 행을 지웠든
    // 바꿨든 같은 결과가 되는 가장 단순한 방법이다.
    await pool.query('DELETE FROM player_stack WHERE player_id = $1', [playerId]);
    for (const stack of stacksSnapshot) {
      await pool.query(
        `INSERT INTO player_stack (player_id, stack_template_id, amount)
         VALUES ($1, $2, $3)`,
        [playerId, stack.stack_template_id, stack.amount],
      );
    }
  });

  it('rejects with 409 already_max_level and consumes nothing when the gear is already +20', async () => {
    const maxedGearId = await createGear(20);
    const stacksBefore = await readStacks();

    // 에러를 던지는 비동기 함수는 await expect(...).rejects로 받는다. 이 줄이 빠지면
    // 던져진 에러가 테스트 밖으로 터져서 "단언 실패"가 아니라 "예상 못 한 에러"로 보인다.
    await expect(attemptUpgrade(playerId, maxedGearId)).rejects.toMatchObject({
      status: 409,
      reason: 'already_max_level',
    });

    // 거부만 확인하면 "에러를 던졌지만 재료는 이미 나갔다"는 버그를 놓친다.
    // 재료 소모는 upgrade.ts의 만렙 검사보다 뒤에 있어야 하므로 그대로여야 한다.
    const stacksAfter = await readStacks();
    expect(stacksAfter).toEqual(stacksBefore);
    expect(await readGold()).toBe(1000);
  });

  it('rolls back the crest that was already spent when the refining material is missing', async () => {
    // +4 → +5는 crest 2번 1개와 정제 재료 4번 1개가 든다(upgrade 표의 5단계 행).
    // 강화는 crest를 먼저 태우고 정제 재료를 나중에 태운다. 4번만 지워 두면 crest가
    // 이미 소모된 뒤에 막히므로, "쓴 crest가 되돌아오는가"를 볼 수 있다.
    const gearId = await createGear(4);
    await pool.query(
      'DELETE FROM player_stack WHERE player_id = $1 AND stack_template_id = $2',
      [playerId, 4],
    );
    const stacksBefore = await readStacks();

    await expect(attemptUpgrade(playerId, gearId)).rejects.toMatchObject({
      status: 409,
      reason: 'insufficient_materials',
      details: { stackTemplateId: 4, need: 1, held: 0 },
    });

    // 롤백이 없다면 crest 2번이 1개 줄어 있을 것이다.
    const stacksAfter = await readStacks();
    expect(stacksAfter).toEqual(stacksBefore);
    expect(await readUpgradeLevel(gearId)).toBe(4);
    expect(await readGold()).toBe(1000);
  });

  it('burns the materials but keeps the level when the roll fails', async () => {
    // +4 → +5의 성공률은 70%다. Math.random() * 100 = 99는 70보다 크므로 실패한다.
    // 난수를 고정하지 않으면 이 테스트는 30%만 통과하는 도박이 된다.
    const gearId = await createGear(4);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const stacksBefore = await readStacks();

    const result = await attemptUpgrade(playerId, gearId);

    expect(result.upgraded).toBe(false);
    expect(await readUpgradeLevel(gearId)).toBe(4);

    // "실패는 롤백이 아니다": crest 2번과 정제 재료 4번이 각각 1개씩 나가 있어야 한다.
    const expectedStacks = stacksBefore.map((stack) =>
      [2, 4].includes(stack.stack_template_id)
        ? { ...stack, amount: stack.amount - 1 }
        : stack,
    );
    expect(await readStacks()).toEqual(expectedStacks);

    // 골드도 재료와 같이 사라진다. +5의 비용은 40이다.
    expect(await readGold()).toBe(960);
    expect(result.gold).toBe(960);
  });

  // 11단 이상의 문장은 번호가 시드 순서에 달려 있어 이름으로 찾는다. 돌려주는 값은 [번호, 남은 개수 읽기]에 쓴다.
  async function giveCrest(name: string, amount: number) {
    const result = await pool.query<{ stack_template_id: number }>(
      `INSERT INTO player_stack (player_id, stack_template_id, amount)
       VALUES ($1, (SELECT stack_template_id FROM stack_template WHERE name = $2), $3)
       ON CONFLICT (player_id, stack_template_id) DO UPDATE SET amount = EXCLUDED.amount
       RETURNING stack_template_id`,
      [playerId, name, amount],
    );
    return result.rows[0].stack_template_id;
  }

  async function amountOf(stackTemplateId: number) {
    return (await readStacks()).find((s) => s.stack_template_id === stackTemplateId)?.amount ?? 0;
  }

  // +19는 마지막 단계다. 상한을 19로 잘못 잡으면 여기서 걸린다. 문장 3개를 넣고 남는 수를 본다.
  it.each([
    [10, 'Heirloom Crest', 2, 880],
    [15, 'Prize Crest', 2, 840],
    [19, 'Prize Crest', 0, 840],
  ])('DT3: from +%i the next step spends %s, leaving %i, at the higher gold cost', async (level, crestName, crestsLeft, goldLeft) => {
    const gearId = await createGear(level);
    const crestId = await giveCrest(crestName, 3);
    vi.spyOn(Math, 'random').mockReturnValue(0);

    const result = await attemptUpgrade(playerId, gearId);

    expect(result.upgraded).toBe(true);
    expect(await readUpgradeLevel(gearId)).toBe(level + 1);
    expect(await amountOf(crestId)).toBe(crestsLeft);
    expect(await amountOf(4)).toBe(39);
    expect(await readGold()).toBe(goldLeft);
  });

  it('UG1: fails the first step on a roll of 91, spending the materials', async () => {
    // +0 → +1은 90%다. 난수 0.91은 90 이상이라 실패해야 한다.
    const gearId = await createGear(0);
    vi.spyOn(Math, 'random').mockReturnValue(0.91);
    const stacksBefore = await readStacks();

    const result = await attemptUpgrade(playerId, gearId);

    expect(result.upgraded).toBe(false);
    expect(await readUpgradeLevel(gearId)).toBe(0);
    expect(await readStacks()).toEqual(
      stacksBefore.map((stack) =>
        [1, 4].includes(stack.stack_template_id) ? { ...stack, amount: stack.amount - 1 } : stack,
      ),
    );
  });

  it('charges the gold cost of the target level and returns the new balance', async () => {
    const gearId = await createGear(4);
    vi.spyOn(Math, 'random').mockReturnValue(0);

    const result = await attemptUpgrade(playerId, gearId);

    expect(result.upgraded).toBe(true);
    expect(result.gold).toBe(960);
    expect(await readGold()).toBe(960);
  });

  it('allows an attempt that spends the last of the gold', async () => {
    const gearId = await createGear(4);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await setGold(40);

    const result = await attemptUpgrade(playerId, gearId);

    expect(result.gold).toBe(0);
    expect(await readUpgradeLevel(gearId)).toBe(5);
  });

  it('rejects with 409 insufficient_gold and consumes nothing when one gold short', async () => {
    const gearId = await createGear(4);
    await setGold(39);
    const stacksBefore = await readStacks();

    await expect(attemptUpgrade(playerId, gearId)).rejects.toMatchObject({
      status: 409,
      reason: 'insufficient_gold',
      details: { need: 40, held: 39 },
    });

    expect(await readStacks()).toEqual(stacksBefore);
    expect(await readUpgradeLevel(gearId)).toBe(4);
    expect(await readGold()).toBe(39);
  });

  it('lets only one of two simultaneous attempts through when the gold covers one', async () => {
    // 재료는 두 번 치를 넣어 둔다. 그래야 두 번째 요청을 막는 것이 골드뿐이다.
    await pool.query(
      'UPDATE player_stack SET amount = 10 WHERE player_id = $1 AND stack_template_id IN (2, 4)',
      [playerId],
    );
    const gearIds = [await createGear(4), await createGear(4)];
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await setGold(40);

    // 그냥 동시에 부르면 두 번째가 늦게 출발해 첫 번째의 커밋 뒤에 골드를 읽을 수 있고, 그러면
    // 잠금이 없어도 통과한다. 그래서 제3의 연결이 문장 행을 먼저 잠가 둘 다 멈춰 세운 뒤에 푼다.
    const blocker = await pool.connect();
    let attempts;
    try {
      await blocker.query('BEGIN');
      await blocker.query(
        'SELECT 1 FROM player_stack WHERE player_id = $1 AND stack_template_id = 2 FOR UPDATE',
        [playerId],
      );

      attempts = Promise.allSettled(gearIds.map((id) => attemptUpgrade(playerId, id)));

      // 두 요청이 모두 어떤 잠금 앞에서 기다릴 때까지 본다.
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

    const results = await attempts;

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { reason: 'insufficient_gold' },
    });
    expect(await readGold()).toBe(0);
  });

  it('rejects with 404 gear_not_found and consumes nothing when the gear belongs to another player', async () => {
    // +4로 만드는 이유: 소유자 검사가 사라져도 5단계 비용 행이 있어서, 요청이 TypeError가
    // 아니라 "내 재료가 실제로 소모되는 것"으로 이어진다. 그래야 이 테스트가 검사의
    // 부재를 정확히 잡는다.
    const otherPlayerId = await createOtherPlayer();
    const foreignGearId = await createGear(4, otherPlayerId);
    const stacksBefore = await readStacks();

    // 남의 장비는 없는 장비와 같은 404로 합쳐진다(upgrade.ts의 gear_not_found 검사).
    await expect(attemptUpgrade(playerId, foreignGearId)).rejects.toMatchObject({
      status: 404,
      reason: 'gear_not_found',
    });

    // 내 재료가 안 나갔고, 남의 장비 단계도 그대로여야 한다.
    expect(await readStacks()).toEqual(stacksBefore);
    expect(await readUpgradeLevel(foreignGearId)).toBe(4);
  });
});

// 위 테스트들은 attemptUpgrade를 직접 불러서 route를 거치지 않는다. 주소의 ID를 거르는 검사는
// route에 있으므로 HTTP 요청을 보내야 확인된다.
describe('upgrade HTTP', () => {
  let createdToken: string | undefined;

  afterEach(async () => {
    if (createdToken !== undefined) {
      await pool.query('DELETE FROM player WHERE guest_token = $1::uuid', [createdToken]);
    }
  });

  it('answers 404 gear_not_found, not 500, for a non-numeric gear id', async () => {
    const app = createApp();
    const guest = await request(app).post('/api/guest');
    const cookie = String(guest.headers['set-cookie']).split(';')[0];
    createdToken = cookie.slice('farmdelve_guest='.length);

    const res = await request(app).post('/api/gear/abc/upgrade').set('Cookie', cookie);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ reason: 'gear_not_found' });
  });
});
