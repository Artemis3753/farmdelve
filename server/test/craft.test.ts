// craftItem 테스트. upgrade.test.ts와 같은 이유로 진짜 PostgreSQL(farmdelve_test)에
// 붙는다. "모자라면 아무것도 안 바뀐다"는 약속은 트랜잭션이 지켜 주는 것이다.
//
// 케이스 번호 CF1~CF3은 2026-12-05에 J가 승인한 목록이다. 서비스가 먼저 있었고
// 테스트는 대장간에 Craft 창을 붙일 때 나중에 달았다.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import pool from '../db/pool.js';
import { craftItem } from '../services/craft.js';

describe('craftItem', () => {
  // 테스트마다 새 플레이어를 만들고 지운다. CASCADE가 가방까지 치우므로 seed
  // 플레이어를 건드리지 않고, 되돌려 놓을 스냅샷도 필요 없다.
  let playerId: number;
  let ironrootId: number;
  let refinedId: number;
  let recipeId: number;

  async function stackTemplateIdOf(name: string) {
    const result = await pool.query<{ stack_template_id: number }>(
      'SELECT stack_template_id FROM stack_template WHERE name = $1',
      [name],
    );
    return result.rows[0].stack_template_id;
  }

  // 행이 없으면 0개다 — player_stack은 0인 행을 두지 않는다.
  async function amountOf(stackTemplateId: number) {
    const result = await pool.query<{ amount: number }>(
      'SELECT amount FROM player_stack WHERE player_id = $1 AND stack_template_id = $2',
      [playerId, stackTemplateId],
    );
    return result.rows[0]?.amount ?? 0;
  }

  // 새 게스트에게는 Ironroot가 없으므로 INSERT 한 번이면 원하는 개수가 된다.
  async function giveIronroot(amount: number) {
    await pool.query(
      'INSERT INTO player_stack (player_id, stack_template_id, amount) VALUES ($1, $2, $3)',
      [playerId, ironrootId, amount],
    );
  }

  beforeEach(async () => {
    const created = await pool.query<{ player_id: number }>('SELECT create_player() AS player_id');
    playerId = created.rows[0].player_id;

    ironrootId = await stackTemplateIdOf('Ironroot');
    refinedId = await stackTemplateIdOf('Refined Ironroot');

    // 레시피 번호는 DB가 매기므로 "무엇을 만드는가"로 찾는다.
    const recipe = await pool.query<{ recipe_id: number }>(
      'SELECT recipe_id FROM recipe WHERE crafted_stack_template_id = $1',
      [refinedId],
    );
    recipeId = recipe.rows[0].recipe_id;
  });

  afterEach(async () => {
    await pool.query('DELETE FROM player WHERE player_id = $1', [playerId]);
  });

  it('CF1: spends 5 Ironroot and adds 1 Refined Ironroot', async () => {
    await giveIronroot(7);
    const refinedBefore = await amountOf(refinedId);

    const result = await craftItem(playerId, recipeId);

    expect(result.stacks).toEqual([
      { stackTemplateId: ironrootId, amount: 2 },
      { stackTemplateId: refinedId, amount: refinedBefore + 1 },
    ]);
    // 응답만 맞고 커밋이 빠지는 경우를 잡으려고 DB를 따로 읽는다.
    expect(await amountOf(ironrootId)).toBe(2);
    expect(await amountOf(refinedId)).toBe(refinedBefore + 1);
  });

  it('CF2: rejects with 409 and changes nothing when one Ironroot short', async () => {
    await giveIronroot(4);
    const refinedBefore = await amountOf(refinedId);

    await expect(craftItem(playerId, recipeId)).rejects.toMatchObject({
      status: 409,
      reason: 'insufficient_materials',
      details: { stackTemplateId: ironrootId, need: 5, held: 4 },
    });

    expect(await amountOf(ironrootId)).toBe(4);
    expect(await amountOf(refinedId)).toBe(refinedBefore);
  });

  it('CF3: rejects with 404 for a recipe that does not exist', async () => {
    await giveIronroot(5);

    await expect(craftItem(playerId, 999999)).rejects.toMatchObject({
      status: 404,
      reason: 'recipe_not_found',
    });

    expect(await amountOf(ironrootId)).toBe(5);
  });

  // 문장 내림 변환(2026-12-06). 서비스 코드가 같은 레시피 경로를 타므로, 이 테스트가 보는 것은
  // "seed의 레시피 행이 1:2에 올바른 방향인가"다. 방향이 뒤집히거나 비율이 틀리면 여기서 걸린다.
  it('CF4: converts 1 Harvest Crest into 2 Sprout Crests', async () => {
    const harvestId = await stackTemplateIdOf('Harvest Crest');
    const sproutId = await stackTemplateIdOf('Sprout Crest');
    // 새 플레이어의 시작 가방에 이미 Harvest Crest가 있을 수 있어서 INSERT가 아니라 upsert로 3개에 맞춘다.
    await pool.query(
      `INSERT INTO player_stack (player_id, stack_template_id, amount) VALUES ($1, $2, 3)
       ON CONFLICT (player_id, stack_template_id) DO UPDATE SET amount = 3`,
      [playerId, harvestId],
    );
    const sproutBefore = await amountOf(sproutId);
    const recipe = await pool.query<{ recipe_id: number }>(
      `SELECT r.recipe_id
         FROM recipe r
         JOIN recipe_ingredient ri ON ri.recipe_id = r.recipe_id
        WHERE ri.stack_template_id = $1 AND r.crafted_stack_template_id = $2`,
      [harvestId, sproutId],
    );

    await craftItem(playerId, recipe.rows[0].recipe_id);

    expect(await amountOf(harvestId)).toBe(2);
    expect(await amountOf(sproutId)).toBe(sproutBefore + 2);
  });

  it.each([
    ['Prize Crest', 'Heirloom Crest'],
    ['Heirloom Crest', 'Harvest Crest'],
  ])('DT6: converts 1 %s into 2 %s, one way only', async (from, to) => {
    const fromId = await stackTemplateIdOf(from);
    const toId = await stackTemplateIdOf(to);
    await pool.query(
      `INSERT INTO player_stack (player_id, stack_template_id, amount) VALUES ($1, $2, 3)
       ON CONFLICT (player_id, stack_template_id) DO UPDATE SET amount = 3`,
      [playerId, fromId],
    );
    const toBefore = await amountOf(toId);
    const recipes = await pool.query<{ recipe_id: number; ingredient: number; crafted: number }>(
      `SELECT r.recipe_id, ri.stack_template_id AS ingredient, r.crafted_stack_template_id AS crafted
         FROM recipe r
         JOIN recipe_ingredient ri ON ri.recipe_id = r.recipe_id
        WHERE ri.stack_template_id IN ($1, $2) AND r.crafted_stack_template_id IN ($1, $2)`,
      [fromId, toId],
    );
    // 반대 방향 레시피가 있으면 두 줄이 나온다.
    expect(recipes.rows).toHaveLength(1);
    expect(recipes.rows[0]).toMatchObject({ ingredient: fromId, crafted: toId });

    await craftItem(playerId, recipes.rows[0].recipe_id);

    expect(await amountOf(fromId)).toBe(2);
    expect(await amountOf(toId)).toBe(toBefore + 2);
  });

  // 조합 음식(2026-12-15). 재료가 둘인 레시피. 새 플레이어의 가방에 이미 있을 수 있어 upsert로 개수를 맞춘다.
  async function setAmount(stackTemplateId: number, amount: number) {
    await pool.query(
      `INSERT INTO player_stack (player_id, stack_template_id, amount) VALUES ($1, $2, $3)
       ON CONFLICT (player_id, stack_template_id) DO UPDATE SET amount = $3`,
      [playerId, stackTemplateId, amount],
    );
  }

  it('CF5: Potato Pie spends 3 Potato and 3 Wheat and adds 1 Potato Pie', async () => {
    const potatoId = await stackTemplateIdOf('Potato');
    const wheatId = await stackTemplateIdOf('Wheat');
    const pieId = await stackTemplateIdOf('Potato Pie');
    await setAmount(potatoId, 4);
    await setAmount(wheatId, 5);
    const recipe = await pool.query<{ recipe_id: number }>(
      'SELECT recipe_id FROM recipe WHERE crafted_stack_template_id = $1',
      [pieId],
    );

    const result = await craftItem(playerId, recipe.rows[0].recipe_id);

    // 응답에는 줄어든 재료 둘과 결과물이 모두 실린다. 클라이언트가 이 줄들로 가방을 갈아끼운다.
    expect(result.stacks).toEqual(
      expect.arrayContaining([
        { stackTemplateId: potatoId, amount: 1 },
        { stackTemplateId: wheatId, amount: 2 },
        { stackTemplateId: pieId, amount: 1 },
      ]),
    );
    expect(result.stacks).toHaveLength(3);
    expect(await amountOf(potatoId)).toBe(1);
    expect(await amountOf(wheatId)).toBe(2);
    expect(await amountOf(pieId)).toBe(1);
  });

  // 재료는 stack_template_id 순서로 차감한다(교착 방지). Wheat이 Potato보다 먼저라서, Potato가 모자라면
  // Wheat은 이미 깎인 뒤다 — 롤백이 그걸 되돌려야 이 테스트가 통과한다.
  it('CF6: rejects with 409 and spends no Wheat when Potato is one short', async () => {
    const potatoId = await stackTemplateIdOf('Potato');
    const wheatId = await stackTemplateIdOf('Wheat');
    const pieId = await stackTemplateIdOf('Potato Pie');
    await setAmount(potatoId, 2);
    await setAmount(wheatId, 5);
    const recipe = await pool.query<{ recipe_id: number }>(
      'SELECT recipe_id FROM recipe WHERE crafted_stack_template_id = $1',
      [pieId],
    );

    await expect(craftItem(playerId, recipe.rows[0].recipe_id)).rejects.toMatchObject({
      status: 409,
      reason: 'insufficient_materials',
      details: { stackTemplateId: potatoId, need: 3, held: 2 },
    });

    expect(await amountOf(potatoId)).toBe(2);
    expect(await amountOf(wheatId)).toBe(5);
    expect(await amountOf(pieId)).toBe(0);
  });
});
