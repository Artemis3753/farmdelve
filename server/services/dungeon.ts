// Starting and ending a dungeon run. Knows nothing about HTTP; the route picks
// status codes.
//
// Rules are in docs/design-backlog.md ("Dungeon loop and rewards"). What shapes
// the code:
//   - The server only sees a run start and end, so there is no kill count and no
//     resume.
//   - Entry is allowed up to highest_tier_cleared + 2.
//   - An overtime clear counts as a clear but does not raise
//     highest_tier_cleared: the time limit gates progress, not just rewards.
//   - Duration and overtime are derived from end_time - start_time, not stored.
//   - Rewards come from the tier table. Overtime pays half the gold (rounded
//     down) and no crests; a failure pays nothing. Crests gate deeper upgrades,
//     so missing the time costs progress.

import pool from '../db/pool.js';
import { serviceError } from './errors.js';
import { gainStack, spendStack } from './stack.js';

// How many tiers above the best clear a player may enter. The entry check and
// openTiers (player.ts, completeDungeon) share it, so the client's doors and the
// server's refusal cannot drift apart.
export const ENTRY_MARGIN = 2;

// Enters the dungeon. A run left in progress is closed as failed first.
//
// foodId is the food's stack_template_id, or null. The client applies the buff
// (it runs the combat); the server only checks it is a food and takes one.
export async function enterDungeon(playerId: number, tier: number, foodId: number | null = null) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Lock order everywhere: player → plot/gear → stack, dungeon_run last.
    const player = await client.query<{ highest_tier_cleared: number; open_tiers: number }>(
      `SELECT highest_tier_cleared,
              LEAST(highest_tier_cleared + $2, (SELECT MAX(tier) FROM dungeon_tier_template)) AS open_tiers
         FROM player
        WHERE player_id = $1
        FOR UPDATE`,
      [playerId, ENTRY_MARGIN],
    );

    if (player.rowCount === 0) {
      throw serviceError(404, 'player_not_found');
    }

    const { highest_tier_cleared: highest, open_tiers: openTiers } = player.rows[0];

    // Capped at the top tier: best + 2 alone lets tiers past the table reach the INSERT and 500.
    if (tier > openTiers) {
      throw serviceError(409, 'tier_too_high', { highestTierCleared: highest });
    }

    // If spending throws, the run below is never closed or opened.
    const stacks: { stackTemplateId: number; amount: number }[] = [];
    if (foodId !== null) {
      const food = await client.query(
        'SELECT 1 FROM food_template WHERE stack_template_id = $1',
        [foodId],
      );
      // The id is client input; without this any material could be burned as food.
      if (food.rowCount === 0) {
        throw serviceError(404, 'food_not_found');
      }
      stacks.push({ stackTemplateId: foodId, amount: await spendStack(client, playerId, foodId, 1) });
    }

    // Closes an abandoned run (browser closed, so complete never ran). LEAST
    // because now() alone would make a run re-entered three days later a
    // three-day run, and start_time + time_limit alone would be in the future
    // on an early re-entry.
    await client.query(
      `UPDATE dungeon_run r
          SET status = 'failed',
              end_time = LEAST(now(), r.start_time + t.time_limit)
         FROM dungeon_tier_template t
        WHERE t.tier = r.tier
          AND r.player_id = $1
          AND r.status = 'ongoing'`,
      [playerId],
    );

    // dungeon_template_id is not sent because there is one dungeon; with a second
    // this subquery becomes a parameter. start_time is the column DEFAULT now(),
    // so time stays on the server clock. end_time is NULL, which the paired-NULL
    // CHECK in schema.sql ties to 'ongoing'. start_time is a Date because pg
    // returns TIMESTAMPTZ that way.
    const run = await client.query<{ dungeon_run_id: number; start_time: Date }>(
      `INSERT INTO dungeon_run (player_id, dungeon_template_id, tier, status)
       VALUES ($1, (SELECT dungeon_template_id FROM dungeon_template LIMIT 1), $2, 'ongoing')
       RETURNING dungeon_run_id, start_time`,
      [playerId, tier],
    );

    // The limit goes out in the response so the rule lives in one place. An
    // INTERVAL would arrive as an object like { minutes: 5 }, so it is converted
    // to seconds; ::float8 because numeric comes back as a string (see
    // templates.ts). TIME_SCALE is not applied: crops are waiting time, but this
    // is real-time combat.
    const limit = await client.query<{ timeLimitSeconds: number }>(
      `SELECT EXTRACT(EPOCH FROM time_limit)::float8 AS "timeLimitSeconds"
         FROM dungeon_tier_template
        WHERE tier = $1`,
      [tier],
    );

    await client.query('COMMIT');

    return {
      runId: run.rows[0].dungeon_run_id,
      tier,
      startTime: run.rows[0].start_time,
      timeLimitSeconds: limit.rows[0].timeLimitSeconds,
      // Changed bag lines; an empty array keeps the shape so the client merges
      // without a branch.
      stacks,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Ends a run. `cleared` is the client's claim: the server does not watch the
// fight, and cheating prevention is out of scope (backlog).
export async function completeDungeon(playerId: number, runId: number, cleared: boolean) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Player first, same order as enterDungeon, or an entry and a completion for
    // the same player could deadlock. A missing player finds no run below and
    // ends in a 404.
    await client.query('SELECT 1 FROM player WHERE player_id = $1 FOR UPDATE', [playerId]);

    // FOR UPDATE OF r locks only the run, not the read-only tier table. overtime
    // is computed in SQL so the server and DB clocks cannot disagree, and stays a
    // boolean (a 1/0 would leave the reader guessing). status is string, not a
    // union, because a CHECK guards it. The rewards are read here since the tier
    // is already joined.
    const run = await client.query<{
      status: string;
      tier: number;
      overtime: boolean;
      reward_gold: number;
      reward_crest_stack_template_id: number;
      reward_crest_amount: number;
    }>(
      `SELECT r.status, r.tier, now() > r.start_time + t.time_limit overtime,
              t.reward_gold, t.reward_crest_stack_template_id, t.reward_crest_amount
         FROM dungeon_run r
         JOIN dungeon_tier_template t ON t.tier = r.tier
        WHERE r.dungeon_run_id = $1 AND r.player_id = $2
        FOR UPDATE OF r`,
      [runId, playerId],
    );

    // Missing and someone else's run get the same 404, so the id's existence
    // does not leak.
    if (run.rowCount === 0) {
      throw serviceError(404, 'run_not_found');
    }

    // By the paired-NULL CHECK, any non-'ongoing' status already has end_time.
    if (run.rows[0].status !== 'ongoing') {
      throw serviceError(409, 'run_already_ended', { status: run.rows[0].status });
    }

    const {
      tier,
      overtime,
      reward_gold: rewardGold,
      reward_crest_stack_template_id: crestStackId,
      reward_crest_amount: rewardCrests,
    } = run.rows[0];

    // Overtime does not matter here: a late clear is still a clear.
    const status = cleared ? 'cleared' : 'failed';

    await client.query(
      `UPDATE dungeon_run
          SET status = $1, end_time = now()
        WHERE dungeon_run_id = $2`,
      [status, runId],
    );

    // The record rises only if cleared, in time, and above the old record. An
    // overtime clear stays 'cleared' without raising it; otherwise the limit
    // would only trim rewards and never block progress (like a WoW keystone
    // dropping a level on a missed timer). Null means it did not rise.
    let highestTierCleared: number | null = null;

    // When the record rises the open doors change, so they return from the same
    // UPDATE: new record + 2, capped at the top tier. Same formula as openTiers
    // in player.ts.
    let openTiers: number | null = null;

    if (cleared && !overtime) {
      const updated = await client.query<{ highest_tier_cleared: number; open_tiers: number }>(
        `UPDATE player
            SET highest_tier_cleared = GREATEST(highest_tier_cleared, $1)
          WHERE player_id = $2
        RETURNING highest_tier_cleared,
                  LEAST(highest_tier_cleared + $3, (SELECT MAX(tier) FROM dungeon_tier_template)) AS open_tiers`,
        [tier, playerId, ENTRY_MARGIN],
      );

      highestTierCleared = updated.rows[0].highest_tier_cleared;
      openTiers = updated.rows[0].open_tiers;
    }

    // Failure pays 0; overtime pays half the gold (rounded down, so rounding
    // cannot profit) and no crests; in time pays the table values.
    const gainedGold = !cleared ? 0 : overtime ? Math.floor(rewardGold / 2) : rewardGold;
    const gainedCrests = cleared && !overtime ? rewardCrests : 0;

    // Sent even when adding 0: the balance is needed for the response anyway.
    const gold = await client.query<{ gold: number }>(
      `UPDATE player SET gold = gold + $2
        WHERE player_id = $1
        RETURNING gold`,
      [playerId, gainedGold],
    );

    // Skipped at 0: gainStack on a line that does not exist would fail on the
    // amount > 0 CHECK. stacks holds only changed lines.
    const stacks =
      gainedCrests > 0
        ? [{ stackTemplateId: crestStackId, amount: await gainStack(client, playerId, crestStackId, gainedCrests) }]
        : [];

    await client.query('COMMIT');

    // Same shape as the harvest response: stacks and gold are "now", gained is
    // "added this time".
    return {
      status,
      overtime,
      highestTierCleared,
      openTiers,
      stacks,
      gold: gold.rows[0].gold,
      gained: { gold: gainedGold, crests: gainedCrests },
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
