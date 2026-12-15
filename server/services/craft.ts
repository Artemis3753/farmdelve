// Crafting: burn one or more kinds of material to make one kind of result.
//
// Same two parts as upgrading (spendStack takes, gainStack gives), but with no
// dice there is no fork: enough material always crafts, too little changes
// nothing.
//
// A recipe's ingredients are rows in recipe_ingredient, so one burning step is a
// loop over them.

import pool from '../db/pool.js';
import { serviceError } from './errors.js';
import { spendStack, gainStack } from './stack.js';

// Crafts one batch of one recipe. Five batches means five calls: one request is
// one action.
//
// The player row is not locked: the order is player → plot/gear → stack and
// crafting never touches gold. The rule is never reverse the locks you take, not
// take all of them.
export async function craftItem(playerId: number, recipeId: number) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Recipes are definition data nobody changes, so no lock; it would only make
    // requests for the same recipe wait.
    //
    // Generic keys are snake_case because pg keeps column names as row keys; the
    // type states what the DB really returns and the camelCase renaming happens
    // below. All number because the columns are INTEGER (BIGINT or NUMERIC would
    // come back as strings).
    const recipe = await client.query<{
      crafted_stack_template_id: number;
      crafted_amount: number;
    }>(
      `SELECT crafted_stack_template_id, crafted_amount
         FROM recipe
        WHERE recipe_id = $1`,
      [recipeId],
    );

    // recipeId is client input, so it needs this check, like cropTemplateId in
    // planting.
    if (recipe.rowCount === 0) {
      throw serviceError(404, 'recipe_not_found');
    }

    const { crafted_stack_template_id: craftedId, crafted_amount: craftedAmount } = recipe.rows[0];

    // ORDER BY is the lock order: spendStack locks each stack row, and two crafts
    // that took the same two materials in opposite orders could wait on each
    // other forever. A fixed order makes the second one queue behind the first.
    const ingredients = await client.query<{
      stack_template_id: number;
      amount: number;
    }>(
      `SELECT stack_template_id, amount
         FROM recipe_ingredient
        WHERE recipe_id = $1
        ORDER BY stack_template_id`,
      [recipeId],
    );

    // Spend first, as in upgrading. Short material throws a 409 and the catch
    // rolls back, including any ingredient already spent in this loop.
    const spent: { stackTemplateId: number; amount: number }[] = [];
    for (const ingredient of ingredients.rows) {
      const left = await spendStack(
        client,
        playerId,
        ingredient.stack_template_id,
        ingredient.amount,
      );
      spent.push({ stackTemplateId: ingredient.stack_template_id, amount: left });
    }
    const craftedTotal = await gainStack(client, playerId, craftedId, craftedAmount);

    await client.query('COMMIT');

    // Only the changed stacks, the same shape as upgrading and harvesting.
    return {
      stacks: [...spent, { stackTemplateId: craftedId, amount: craftedTotal }],
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
