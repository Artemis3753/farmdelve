// This player's current state, the side that changes with every upgrade.
// templates.ts is the rules of the world.
//
// Gear and materials go out as ids only: the client already holds names, icons
// and base stats as templates.

import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';
import pool from '../db/pool.js';
import { TIME_SCALE } from '../config.js';
import { serviceError } from './errors.js';
import { ENTRY_MARGIN } from './dungeon.js';

// Generic keys are camelCase, unlike equip and craft, because the SQL renames
// with AS and the type states the shape the DB really returns. TS keeps the
// type of each Promise.all position, so each destructured name gets its own
// query's shape.
export async function getPlayer(playerId: number) {
  const [player, gear, slots, stacks, plots, talents] = await Promise.all([
    // nickname lets the clear screen prefill the name field; null if none.
    // openTiers is the highest open door, computed here so only the server holds
    // the entry rule (best clear + ENTRY_MARGIN), capped at the top tier (20).
    pool.query<{ gold: number; highestTierCleared: number; openTiers: number; nickname: string | null; talentPoints: number }>(
      `SELECT gold, highest_tier_cleared AS "highestTierCleared",
              LEAST(highest_tier_cleared + $2, (SELECT MAX(tier) FROM dungeon_tier_template)) AS "openTiers",
              nickname,
              talent_points AS "talentPoints"
         FROM player
        WHERE player_id = $1`,
      [playerId, ENTRY_MARGIN],
    ),

    pool.query<{ gearInstanceId: number; gearTemplateId: number; upgradeLevel: number }>(
      `SELECT gear_instance_id AS "gearInstanceId",
              gear_template_id AS "gearTemplateId",
              upgrade_level    AS "upgradeLevel"
         FROM gear_instance
        WHERE player_id = $1
        ORDER BY gear_instance_id`,
      [playerId],
    ),

    // null because the armor slots start empty (NULL in schema.sql); plain
    // `number` would let code treat an empty slot as a number.
    pool.query<{ slot: string; gearInstanceId: number | null }>(
      `SELECT slot, gear_instance_id AS "gearInstanceId"
         FROM player_gear_slot
        WHERE player_id = $1`,
      [playerId],
    ),

    // A material that reaches 0 loses its row, so a missing one is 0; the client
    // fills those in from the template list.
    pool.query<{ stackTemplateId: number; amount: number }>(
      `SELECT stack_template_id AS "stackTemplateId", amount
         FROM player_stack
        WHERE player_id = $1
        ORDER BY stack_template_id`,
      [playerId],
    ),

    // Always 25 rows, empty plots included, so the screen draws the grid by
    // walking the array. readyAt is computed here because only the server knows
    // both planted_at and growth_time; on the client the time scale and growth
    // rule would live in two places. For an empty plot the LEFT JOIN finds no
    // crop, so planted_at and readyAt are NULL.
    //
    // The times are Date because pg turns TIMESTAMPTZ into one (time + INTERVAL
    // is TIMESTAMPTZ too). The client gets an ISO string, since res.json()
    // serializes a Date.
    pool.query<{
      plotNumber: number;
      cropTemplateId: number | null;
      plantedAt: Date | null;
      readyAt: Date | null;
    }>(
      `SELECT p.plot_number      AS "plotNumber",
              p.crop_template_id AS "cropTemplateId",
              p.planted_at       AS "plantedAt",
              p.planted_at + c.growth_time / $2 AS "readyAt"
         FROM player_plot p
         LEFT JOIN crop_template c ON c.crop_template_id = p.crop_template_id
        WHERE p.player_id = $1
        ORDER BY p.plot_number`,
      [playerId, TIME_SCALE],
    ),

    // Ids only, like gear: the client holds the definitions from /api/templates.
    pool.query<{ talentTemplateId: number }>(
      `SELECT talent_template_id AS "talentTemplateId"
         FROM player_talent
        WHERE player_id = $1
        ORDER BY talent_template_id`,
      [playerId],
    ),
  ]);

  // Near impossible, but a 404 beats letting undefined leak into the response.
  if (player.rowCount === 0) {
    throw serviceError(404, 'player_not_found');
  }

  // Folds the slot rows into one object so the screen can read equipped.head
  // directly:
  //   [ { slot: 'head', gearInstanceId: null }, ... ] → { head: null, ..., weapon: 1 }
  // The key is string, not a union, for the same reason as slot in equip (a CHECK
  // guards it).
  const equipped: Record<string, number | null> = {};
  for (const row of slots.rows) {
    equipped[row.slot] = row.gearInstanceId;
  }

  return {
    ...player.rows[0],
    gear: gear.rows,
    equipped,
    stacks: stacks.rows,
    plots: plots.rows,
    talents: talents.rows.map((row) => row.talentTemplateId),
  };
}

// Allowed nickname characters. Same rule as the CHECK in schema.sql: this side
// returns a 400 with a reason, the CHECK stops writes that skipped this function.
// Change both together. Hangul is only 가-힣 (complete syllables; see schema.sql).
// The '-' goes last in the class so it is literal.
const NICKNAME_PATTERN = /^[A-Za-z0-9가-힣 _-]{2,16}$/;

// Built once at module load because compiling the word list is costly. The
// recommended transformers catch tricks like 'f.u.c.k' and mixed case. English
// only: Korean profanity gets through (known limitation, in the backlog).
const profanityMatcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

// Sets the leaderboard name. PUT because repeating it gives the same result.
//
// Order matters:
//   1. NFC: the same '한' can arrive as one character or three jamo (ㅎ+ㅏ+ㄴ),
//      which would fail the regex and count as length 3.
//   2. Trim, before the check so '  a  ' cannot pass the length on spaces.
//   3. Character rule, then 4. profanity, so a bad name skips the matcher.
export async function setNickname(playerId: number, rawNickname: string) {
  const nickname = rawNickname.normalize('NFC').trim();

  if (!NICKNAME_PATTERN.test(nickname)) {
    throw serviceError(400, 'invalid_nickname');
  }

  if (profanityMatcher.hasMatch(nickname)) {
    throw serviceError(400, 'profane_nickname');
  }

  // One statement is atomic, so no transaction.
  const result = await pool.query<{ nickname: string }>(
    `UPDATE player SET nickname = $2
      WHERE player_id = $1
    RETURNING nickname`,
    [playerId, nickname],
  );

  if (result.rowCount === 0) {
    throw serviceError(404, 'player_not_found');
  }

  // Returns the cleaned name so the input field matches what the leaderboard
  // will show.
  return { nickname: result.rows[0].nickname };
}

// The name shown to others; 'Guest #number' without a nickname, as on the
// leaderboard.
export async function getDisplayName(playerId: number) {
  const result = await pool.query<{ name: string }>(
    `SELECT COALESCE(nickname, 'Guest #' || player_id) AS name
       FROM player
      WHERE player_id = $1`,
    [playerId],
  );
  return result.rows[0].name;
}
