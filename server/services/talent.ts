// Talent points and the talents they are spent on. Knows nothing about HTTP; the
// route picks status codes.
//
// A point is bought once with gold and crops. Spending points is free and can be
// redone any time. Rules are in docs/design-backlog.md ("Talent renewal").

import pool from '../db/pool.js';
import { serviceError } from './errors.js';
import { spendStack } from './stack.js';

// Every point takes the same amount of each. templates.ts sends their ids so the
// screen does not keep a second list.
export const POINT_CROPS = ['Wheat', 'Potato', 'Chili Pepper'];

// Buys the next point. Any failure throws before COMMIT, and the catch rolls back
// whatever was already spent.
export async function buyTalentPoint(playerId: number) {
  // pool.connect(), not pool.query(): BEGIN and COMMIT must share a connection.
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // The player row is the lock, as in upgrade.ts: two purchases from one player
    // run one after the other, so both cannot read the same point count.
    const player = await client.query<{ gold: number; highest_tier_cleared: number; talent_points: number }>(
      `SELECT gold, highest_tier_cleared, talent_points FROM player WHERE player_id = $1 FOR UPDATE`,
      [playerId],
    );
    const { gold: goldHeld, highest_tier_cleared: tierCleared, talent_points: bought } = player.rows[0];

    // Definitions change only on a balance patch, so this row needs no lock.
    const price = await client.query<{ gold_cost: number; crop_amount: number; required_tier_cleared: number }>(
      `SELECT gold_cost, crop_amount, required_tier_cleared
         FROM talent_point_template
        WHERE point_number = $1`,
      [bought + 1],
    );

    if (price.rowCount === 0) {
      throw serviceError(409, 'max_points');
    }

    const { gold_cost: goldCost, crop_amount: cropAmount, required_tier_cleared: requiredTier } = price.rows[0];

    if (tierCleared < requiredTier) {
      throw serviceError(409, 'tier_not_cleared', { need: requiredTier, cleared: tierCleared });
    }

    if (goldHeld < goldCost) {
      throw serviceError(409, 'insufficient_gold', { need: goldCost, held: goldHeld });
    }

    // ORDER BY is the lock order, the same one craft.ts takes, so a purchase and
    // a craft sharing two crops cannot wait on each other forever.
    const crops = await client.query<{ stack_template_id: number }>(
      `SELECT stack_template_id FROM stack_template
        WHERE name = ANY($1)
        ORDER BY stack_template_id`,
      [POINT_CROPS],
    );

    const stacks: { stackTemplateId: number; amount: number }[] = [];
    for (const { stack_template_id: stackTemplateId } of crops.rows) {
      const left = await spendStack(client, playerId, stackTemplateId, cropAmount);
      stacks.push({ stackTemplateId, amount: left });
    }

    const updated = await client.query<{ gold: number; talent_points: number }>(
      `UPDATE player SET gold = gold - $2, talent_points = talent_points + 1
        WHERE player_id = $1
        RETURNING gold, talent_points`,
      [playerId, goldCost],
    );

    await client.query('COMMIT');

    return {
      gold: updated.rows[0].gold,
      talentPoints: updated.rows[0].talent_points,
      stacks,
    };
  } catch (err) {
    // Swallow a failing ROLLBACK so it does not hide the original error.
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Replaces the player's talents with this list (no duplicates; the route checks).
// One rule covers adding, removing and swapping: the costs must fit the points.
export async function setTalents(playerId: number, talentTemplateIds: number[]) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Locked so two saves cannot interleave their DELETE and INSERT.
    const player = await client.query<{ talent_points: number }>(
      `SELECT talent_points FROM player WHERE player_id = $1 FOR UPDATE`,
      [playerId],
    );

    const found = await client.query<{ point_cost: number }>(
      `SELECT point_cost FROM talent_template WHERE talent_template_id = ANY($1::int[])`,
      [talentTemplateIds],
    );

    if (found.rows.length !== talentTemplateIds.length) {
      throw serviceError(404, 'talent_not_found');
    }

    const need = found.rows.reduce((sum, row) => sum + row.point_cost, 0);
    const held = player.rows[0].talent_points;

    if (need > held) {
      throw serviceError(409, 'not_enough_points', { need, held });
    }

    await client.query(`DELETE FROM player_talent WHERE player_id = $1`, [playerId]);
    await client.query(
      `INSERT INTO player_talent (player_id, talent_template_id)
       SELECT $1, unnest($2::int[])`,
      [playerId, talentTemplateIds],
    );

    await client.query('COMMIT');

    return { talents: [...talentTemplateIds].sort((a, b) => a - b) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
