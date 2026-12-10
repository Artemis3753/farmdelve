// The farm. Knows nothing about req or res; it only attaches a status code to
// what it throws.
//
// Rules are in docs/design-backlog.md ("Farm"). What shapes the code:
//   - Planting and harvesting work per plot and are not idempotent: planting a
//     full plot and harvesting an empty one both get a 409.
//   - Growth is not stored. player_plot holds when it was planted and
//     crop_template how long it takes, so the sum answers at any time.

import pool from '../db/pool.js';
import { serviceError } from './errors.js';
import { spendStack, gainStack } from './stack.js';
import { TIME_SCALE } from '../config.js';

// Seeds spent per planting. A code constant, since nothing needs it to differ
// per crop yet.
const SEED_PER_PLANT = 1;

// Plants a seed in one empty plot. If the plot is occupied or seeds are short,
// nothing changes and it throws.
//
// No seedStackTemplateId parameter: crop_template decides the seed. If the client
// sent it, "burn a potato seed to plant wheat" would be possible, and validating
// it would need the same row read anyway.
export async function plantSeed(playerId: number, plotNumber: number, cropTemplateId: number) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Plot before seeds, so the whole codebase keeps one lock order. The 25 plot
    // rows exist from the start, so this is an UPDATE: a row that does not exist
    // cannot be locked with FOR UPDATE. null because an empty plot has a NULL
    // crop_template_id; the check below turns that into a 409.
    const plot = await client.query<{ crop_template_id: number | null }>(
      `SELECT crop_template_id FROM player_plot
        WHERE player_id = $1 AND plot_number = $2
        FOR UPDATE`,
      [playerId, plotNumber],
    );

    // A number outside 1–25 or a missing player finds no row: the same 404 as
    // gear that does not exist or belongs to someone else in upgrade.ts.
    if (plot.rowCount === 0) {
      throw serviceError(404, 'plot_not_found');
    }

    if (plot.rows[0].crop_template_id !== null) {
      throw serviceError(409, 'plot_occupied');
    }

    const crop = await client.query<{ seed_stack_template_id: number }>(
      `SELECT seed_stack_template_id FROM crop_template
        WHERE crop_template_id = $1`,
      [cropTemplateId],
    );

    // cropTemplateId is client input, so unlike upgrade's server-made
    // targetLevel it needs a rowCount check.
    if (crop.rowCount === 0) {
      throw serviceError(404, 'crop_not_found');
    }

    const { seed_stack_template_id: seedId } = crop.rows[0];

    // Short seeds throw a 409 here and the catch rolls everything back.
    const seedLeft = await spendStack(client, playerId, seedId, SEED_PER_PLANT);

    // Neither time is null: the plot was just planted and the crop exists. Dates
    // for the same reason as plantedAt in player.ts.
    const planted = await client.query<{ planted_at: Date; readyAt: Date }>(
      `UPDATE player_plot
          SET crop_template_id = $3, planted_at = NOW()
        WHERE player_id = $1 AND plot_number = $2
        RETURNING planted_at,
                  planted_at + (SELECT growth_time FROM crop_template
                                 WHERE crop_template_id = $3) / $4 AS "readyAt"`,
      [playerId, plotNumber, cropTemplateId, TIME_SCALE],
    );

    await client.query('COMMIT');

    // Write APIs return deltas: one plot and the one seed stack that shrank. All
    // 25 plots come from the GET when the screen opens. readyAt is sent so
    // "when it finishes" stays a server rule (player.ts computes it the same way).
    return {
      plot: {
        plotNumber,
        cropTemplateId,
        plantedAt: planted.rows[0].planted_at,
        readyAt: planted.rows[0].readyAt,
      },
      seedStack: { stackTemplateId: seedId, amount: seedLeft },
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Independent rolls on top of one guaranteed seed. Exclusive branches could give
// the same expected value but never 4, and 4 is the rare jackpot.
const SEED_ROLLS = [
  { chance: 0.2, bonus: 1 },
  { chance: 0.1, bonus: 2 },
];

export function rollSeeds(random: () => number = Math.random): number {
  return SEED_ROLLS.reduce((seeds, roll) => seeds + (random() < roll.chance ? roll.bonus : 0), 1);
}

// The odds shown on screen come from the same rolls, so they cannot drift apart.
export function seedOdds(): { seeds: number; percent: number }[] {
  let outcomes = [{ seeds: 1, chance: 1 }];
  for (const roll of SEED_ROLLS) {
    outcomes = outcomes.flatMap((o) => [
      { seeds: o.seeds, chance: o.chance * (1 - roll.chance) },
      { seeds: o.seeds + roll.bonus, chance: o.chance * roll.chance },
    ]);
  }
  return outcomes
    .sort((a, b) => a.seeds - b.seeds)
    .map((o) => ({ seeds: o.seeds, percent: Math.round(o.chance * 100) }));
}

// Harvests one fully grown plot: produce and seeds go to the bag, gold goes up,
// and the plot empties.
//
// Lock order is broad to narrow: player → plot → stack.
export async function harvestCrop(playerId: number, plotNumber: number) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Locked first because gold changes. gold is unused; the SELECT is just how
    // the lock is taken.
    const player = await client.query<{ gold: number }>(
      `SELECT gold FROM player WHERE player_id = $1 FOR UPDATE`,
      [playerId],
    );

    if (player.rowCount === 0) {
      throw serviceError(404, 'player_not_found');
    }

    // LEFT JOIN so an empty plot (crop_template_id NULL) still returns a row;
    // an inner JOIN would merge "plot does not exist" (404) with "plot is empty"
    // (409). FOR UPDATE OF p locks only the plot, not the definition table. The
    // growth check is in SQL so the server and DB clocks cannot disagree.
    //
    // The generic is two shapes, not number | null per column: for an empty plot
    // every c.* column and ready are NULL, for a planted one all are filled (the
    // paired CHECK in schema.sql and NOT NULL columns guarantee no half-filled
    // row). With two shapes, checking crop_template_id alone narrows the rest;
    // per-column nulls would still block gainStack, which takes a number.
    const plot = await client.query<
      | {
          crop_template_id: null;
          crop_stack_template_id: null;
          seed_stack_template_id: null;
          crop_amount: null;
          harvest_gold: null;
          ready: null;
        }
      | {
          crop_template_id: number;
          crop_stack_template_id: number;
          seed_stack_template_id: number;
          crop_amount: number;
          harvest_gold: number;
          ready: boolean;
        }
    >(
      `SELECT p.crop_template_id,
              c.crop_stack_template_id, c.seed_stack_template_id,
              c.crop_amount, c.harvest_gold,
              p.planted_at + c.growth_time / $3 <= now() AS ready
         FROM player_plot p
         LEFT JOIN crop_template c ON c.crop_template_id = p.crop_template_id
        WHERE p.player_id = $1 AND p.plot_number = $2
        FOR UPDATE OF p`,
      [playerId, plotNumber, TIME_SCALE],
    );

    if (plot.rowCount === 0) {
      throw serviceError(404, 'plot_not_found');
    }

    const {
      crop_template_id: cropTemplateId,
      crop_stack_template_id: cropStackId,
      seed_stack_template_id: seedStackId,
      crop_amount: cropAmount,
      harvest_gold: harvestGold,
      ready,
    } = plot.rows[0];

    // Checked before `ready` so an empty plot answers plot_empty, not not_ready.
    // TS also needs it to narrow the types for gainStack.
    if (cropTemplateId === null) {
      throw serviceError(409, 'plot_empty');
    }

    if (!ready) {
      throw serviceError(409, 'not_ready');
    }

    // The seed return is rolled on the server, like upgrade's dice.
    const seedGain = rollSeeds();

    // Order does not matter: the player row is held and the stacks are separate
    // rows.
    const cropLeft = await gainStack(client, playerId, cropStackId, cropAmount);
    const seedLeft = await gainStack(client, playerId, seedStackId, seedGain);

    const gold = await client.query<{ gold: number }>(
      `UPDATE player SET gold = gold + $2
        WHERE player_id = $1
        RETURNING gold`,
      [playerId, harvestGold],
    );

    // Both columns must go NULL together; the pairing CHECK refuses just one.
    await client.query(
      `UPDATE player_plot
          SET crop_template_id = NULL, planted_at = NULL
        WHERE player_id = $1 AND plot_number = $2`,
      [playerId, plotNumber],
    );

    await client.query('COMMIT');

    return {
      // Same shape as the planting response, so the client handles both alike.
      plot: { plotNumber, cropTemplateId: null, plantedAt: null },
      stacks: [
        { stackTemplateId: cropStackId, amount: cropLeft },
        { stackTemplateId: seedStackId, amount: seedLeft },
      ],
      gold: gold.rows[0].gold,

      // stacks and gold are "now", gained is "added this time". The seed count is
      // a server roll, so the client should not derive it by subtracting.
      gained: {
        // The amount added, not the balance above; the nesting tells them apart.
        gold: harvestGold,
        crop: cropAmount,
        seeds: seedGain,
      },
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
