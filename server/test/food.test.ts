// 음식을 들고 던전에 들어가는 규칙(2026-12-05, 케이스 FD1~FD4는 J 승인). 진짜 PostgreSQL(farmdelve_test)에 붙는다 —
// "차감이 안 되면 런도 안 생긴다"는 약속은 트랜잭션이 지켜 주는 것이다.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import pool from '../db/pool.js';
import { enterDungeon } from '../services/dungeon.js';

describe('enterDungeon with food', () => {
  // 테스트마다 새 플레이어를 만들고 지운다. CASCADE가 런과 가방까지 치운다.
  let playerId: number;
  let mashId: number;

  async function stackTemplateIdOf(name: string) {
    const result = await pool.query<{ stack_template_id: number }>(
      'SELECT stack_template_id FROM stack_template WHERE name = $1',
      [name],
    );
    return result.rows[0].stack_template_id;
  }

  async function amountOf(stackTemplateId: number) {
    const result = await pool.query<{ amount: number }>(
      'SELECT amount FROM player_stack WHERE player_id = $1 AND stack_template_id = $2',
      [playerId, stackTemplateId],
    );
    return result.rows[0]?.amount ?? 0;
  }

  // 새 게스트에게는 음식이 없으므로 INSERT 한 번이면 원하는 개수가 된다.
  async function give(stackTemplateId: number, amount: number) {
    await pool.query(
      'INSERT INTO player_stack (player_id, stack_template_id, amount) VALUES ($1, $2, $3)',
      [playerId, stackTemplateId, amount],
    );
  }

  async function readRuns() {
    const result = await pool.query<{ dungeon_run_id: number; status: string }>(
      'SELECT dungeon_run_id, status FROM dungeon_run WHERE player_id = $1 ORDER BY dungeon_run_id',
      [playerId],
    );
    return result.rows;
  }

  beforeEach(async () => {
    const created = await pool.query<{ player_id: number }>('SELECT create_player() AS player_id');
    playerId = created.rows[0].player_id;
    mashId = await stackTemplateIdOf('Mashed Potato');
  });

  afterEach(async () => {
    await pool.query('DELETE FROM player WHERE player_id = $1', [playerId]);
  });

  it('FD1: spends one food and opens the run', async () => {
    await give(mashId, 2);

    const result = await enterDungeon(playerId, 1, mashId);

    expect(result.stacks).toEqual([{ stackTemplateId: mashId, amount: 1 }]);
    expect(await amountOf(mashId)).toBe(1);
    expect(await readRuns()).toEqual([{ dungeon_run_id: result.runId, status: 'ongoing' }]);
  });

  it('FD2: entering without food leaves the bag alone', async () => {
    await give(mashId, 2);

    const result = await enterDungeon(playerId, 1);

    expect(result.stacks).toEqual([]);
    expect(await amountOf(mashId)).toBe(2);
  });

  it('FD3: with no food left it rejects with 409, opens no run and keeps the ongoing one', async () => {
    const first = await enterDungeon(playerId, 1);

    await expect(enterDungeon(playerId, 1, mashId)).rejects.toMatchObject({
      status: 409,
      reason: 'insufficient_materials',
    });

    // 앞의 런을 'failed'로 닫는 UPDATE까지 함께 되돌려져야 한다.
    expect(await readRuns()).toEqual([{ dungeon_run_id: first.runId, status: 'ongoing' }]);
  });

  it('FD4: rejects with 404 for an item that is not food, and consumes nothing', async () => {
    const refinedId = await stackTemplateIdOf('Refined Ironroot');
    const before = await amountOf(refinedId);

    await expect(enterDungeon(playerId, 1, refinedId)).rejects.toMatchObject({
      status: 404,
      reason: 'food_not_found',
    });

    expect(await amountOf(refinedId)).toBe(before);
    expect(await readRuns()).toEqual([]);
  });

  // 조합 음식도 단일 음식과 같은 경로다. 이 테스트가 보는 것은 food_template의 복합 PK에서 능력치가 둘인
  // 음식이 "음식이다"로 통과하는가다.
  it('FD9: enters with a Potato Pie, which raises two stats, and spends one', async () => {
    const pieId = await stackTemplateIdOf('Potato Pie');
    await give(pieId, 2);

    const result = await enterDungeon(playerId, 1, pieId);

    expect(result.stacks).toEqual([{ stackTemplateId: pieId, amount: 1 }]);
    expect(await amountOf(pieId)).toBe(1);
  });
});
