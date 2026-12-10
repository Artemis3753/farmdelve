// Gear upgrading. Knows nothing about HTTP; the route picks status codes.
//
// Rules are in docs/design-backlog.md ("Gear upgrading"). Two shape the code:
//   - A failure is not a rollback: materials burn and the level stays. Undoing
//     it would allow unlimited retries.
//   - The server rolls the dice; the client only says which gear.

import pool from '../db/pool.js';
import { serviceError } from './errors.js';
import { spendStack } from './stack.js';

// Attempts one upgrade. Success or failure, materials are spent and the result
// returned. If materials are short or the gear is at +10, nothing is spent and
// it throws.
export async function attemptUpgrade(playerId: number, gearInstanceId: number) {
  // pool.connect(), not pool.query(): BEGIN and COMMIT must share a connection.
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Player, then gear, then materials: one lock order across the codebase
    // prevents deadlocks. The player lock also keeps two attempts on different
    // gear from both passing the gold check with the same gold.
    const player = await client.query<{ gold: number }>(
      `SELECT gold FROM player WHERE player_id = $1 FOR UPDATE`,
      [playerId],
    );

    const gear = await client.query<{ upgrade_level: number }>(
      `SELECT upgrade_level FROM gear_instance
        WHERE gear_instance_id = $1 AND player_id = $2
        FOR UPDATE`,
      [gearInstanceId, playerId],
    );

    // Missing and someone else's gear are merged on purpose: telling them apart
    // would leak that the id exists.
    if (gear.rowCount === 0) {
      throw serviceError(404, 'gear_not_found');
    }

    const currentLevel = gear.rows[0].upgrade_level;

    // The cap of 10 must match the CHECK on gear_instance.upgrade_level.
    if (currentLevel >= 10) {
      throw serviceError(409, 'already_max_level', { upgradeLevel: currentLevel });
    }

    // A cost row is "the cost of going from n-1 to n", so it is looked up by the
    // target level. After the cap check this is 1–10 and seed.sql has every row,
    // so the lookup is never empty (TS does not check that either).
    const targetLevel = currentLevel + 1;

    // successRate must stay a number for the dice comparison. If the column
    // became NUMERIC, pg would return a string and this type could not catch it,
    // so the INTEGER in schema.sql and this type change together.
    const cost = await client.query<{
      success_rate: number;
      crest_stack_template_id: number;
      crest_amount: number;
      material_stack_template_id: number;
      material_amount: number;
      gold_cost: number;
    }>(
      `SELECT success_rate, gold_cost,
              crest_stack_template_id, crest_amount,
              material_stack_template_id, material_amount
         FROM upgrade
        WHERE upgrade_level = $1`,
      [targetLevel],
    );

    const {
      success_rate: successRate,
      crest_stack_template_id: crestId,
      crest_amount: crestNeed,
      material_stack_template_id: materialId,
      material_amount: materialNeed,
      gold_cost: goldCost,
    } = cost.rows[0];

    const goldHeld = player.rows[0].gold;
    if (goldHeld < goldCost) {
      throw serviceError(409, 'insufficient_gold', { need: goldCost, held: goldHeld });
    }

    // Spent before the dice: the other order invites "it failed, skip the
    // charge", which opens unlimited retries. Short materials throw here and the
    // catch rolls back.
    const crestLeft = await spendStack(client, playerId, crestId, crestNeed);
    const materialLeft = await spendStack(client, playerId, materialId, materialNeed);
    const gold = await client.query<{ gold: number }>(
      `UPDATE player SET gold = gold - $2
        WHERE player_id = $1
        RETURNING gold`,
      [playerId, goldCost],
    );

    // Math.random() is in [0, 1) and successRate is a whole percent, so the roll
    // is scaled to match. It never reaches 1, so 100% is exactly 100%.
    const upgraded = Math.random() * 100 < successRate;

    // On failure nothing more happens: committing with the materials gone is
    // what "a failure is not a rollback" means.
    if (upgraded) {
      await client.query(
        `UPDATE gear_instance SET upgrade_level = upgrade_level + 1
          WHERE gear_instance_id = $1`,
        [gearInstanceId],
      );
    }

    await client.query('COMMIT');

    return {
      upgraded,
      gear: {
        gearInstanceId,
        upgradeLevel: upgraded ? targetLevel : currentLevel,
      },
      gold: gold.rows[0].gold,
      // Only the changed materials, not the whole bag.
      stacks: [
        { stackTemplateId: crestId, amount: crestLeft },
        { stackTemplateId: materialId, amount: materialLeft },
      ],
    };
  } catch (err) {
    // Swallow a failing ROLLBACK (e.g. the connection is gone) so it does not
    // hide the original error.
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    // Always return the connection, or the pool leaks until requests hang.
    client.release();
  }
}
