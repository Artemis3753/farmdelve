// Talent buying. Knows nothing about HTTP; the route picks status codes.
//
// A talent is bought once for gold and kept. Rules are in docs/design-backlog.md
// ("Playtest 1"), the definitions in talent_template.

import pool from '../db/pool.js';
import { serviceError } from './errors.js';

// Buys one talent. Checks run cheapest-to-explain first: unknown talent, already
// owned, tier not cleared, then gold. Any failure throws before anything is
// written, and the catch rolls back.
export async function buyTalent(playerId: number, talentTemplateId: number) {
  // pool.connect(), not pool.query(): BEGIN and COMMIT must share a connection.
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // The player row is the lock, as in upgrade.ts: two purchases from one player
    // run one after the other, so neither the gold check nor the already-owned
    // check can be passed by both.
    const player = await client.query<{ gold: number; highest_tier_cleared: number }>(
      `SELECT gold, highest_tier_cleared FROM player WHERE player_id = $1 FOR UPDATE`,
      [playerId],
    );

    // Definitions change only on a balance patch, so this row needs no lock.
    const talent = await client.query<{ gold_cost: number; required_tier_cleared: number }>(
      `SELECT gold_cost, required_tier_cleared
         FROM talent_template
        WHERE talent_template_id = $1`,
      [talentTemplateId],
    );

    if (talent.rowCount === 0) {
      throw serviceError(404, 'talent_not_found');
    }

    const { gold_cost: goldCost, required_tier_cleared: requiredTier } = talent.rows[0];
    const { gold: goldHeld, highest_tier_cleared: tierCleared } = player.rows[0];

    const owned = await client.query(
      `SELECT 1 FROM player_talent WHERE player_id = $1 AND talent_template_id = $2`,
      [playerId, talentTemplateId],
    );

    if (owned.rowCount !== 0) {
      throw serviceError(409, 'already_owned');
    }

    if (tierCleared < requiredTier) {
      throw serviceError(409, 'tier_not_cleared', { need: requiredTier, cleared: tierCleared });
    }

    if (goldHeld < goldCost) {
      throw serviceError(409, 'insufficient_gold', { need: goldCost, held: goldHeld });
    }

    const gold = await client.query<{ gold: number }>(
      `UPDATE player SET gold = gold - $2
        WHERE player_id = $1
        RETURNING gold`,
      [playerId, goldCost],
    );
    await client.query(
      `INSERT INTO player_talent (player_id, talent_template_id) VALUES ($1, $2)`,
      [playerId, talentTemplateId],
    );

    // The whole owned list, so the client replaces its copy instead of merging.
    const talents = await client.query<{ talent_template_id: number }>(
      `SELECT talent_template_id FROM player_talent
        WHERE player_id = $1
        ORDER BY talent_template_id`,
      [playerId],
    );

    await client.query('COMMIT');

    return {
      gold: gold.rows[0].gold,
      talents: talents.rows.map((row) => row.talent_template_id),
    };
  } catch (err) {
    // Swallow a failing ROLLBACK so it does not hide the original error.
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
