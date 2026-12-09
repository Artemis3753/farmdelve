// Crafting: burn one kind of material to make one kind of result.
//
// Same two parts as upgrading (spendStack takes, gainStack gives), but with no
// dice there is no fork: enough material always crafts, too little changes
// nothing.
//
// A recipe has exactly one ingredient, as schema.sql says. If one ever needs two,
// split `recipe` into two tables then.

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
      ingredient_stack_template_id: number;
      ingredient_amount: number;
      crafted_stack_template_id: number;
      crafted_amount: number;
    }>(
      `SELECT ingredient_stack_template_id, ingredient_amount,
              crafted_stack_template_id, crafted_amount
         FROM recipe
        WHERE recipe_id = $1`,
      [recipeId],
    );

    // recipeId is client input, so it needs this check, like cropTemplateId in
    // planting.
    if (recipe.rowCount === 0) {
      throw serviceError(404, 'recipe_not_found');
    }

    const {
      ingredient_stack_template_id: ingredientId,
      ingredient_amount: ingredientNeed,
      crafted_stack_template_id: craftedId,
      crafted_amount: craftedAmount,
    } = recipe.rows[0];

    // Spend first, as in upgrading. Short material throws a 409 and the catch
    // rolls back.
    const ingredientLeft = await spendStack(client, playerId, ingredientId, ingredientNeed);
    const craftedTotal = await gainStack(client, playerId, craftedId, craftedAmount);

    await client.query('COMMIT');

    // Only the two changed stacks, the same shape as upgrading and harvesting.
    return {
      stacks: [
        { stackTemplateId: ingredientId, amount: ingredientLeft },
        { stackTemplateId: craftedId, amount: craftedTotal },
      ],
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
