// Leaderboard by highest tier. Nothing new is stored: it ranks from the
// start_time, end_time and status every run already has (no stored duration, as
// in dungeon.ts).
//
// Rules:
//   - One board: a higher tier ranks above, and within a tier the faster run
//     does. One board per tier would leave twenty nearly empty with few players.
//   - Only runs cleared in time, the same line as highest_tier_cleared in
//     dungeon.ts: what is not progress does not rank.
//   - One row per player, their fastest run at their highest tier. Listing every
//     run would let one person fill the top alone.
//   - Top 10 plus the player's own entry, so someone outside the top 10 still
//     sees their rank.
//
// When the 30-day cleanup (cleanup-guests.sql) deletes a guest, CASCADE removes
// their runs and the entry drops off the board. Accepted.

import pool from '../db/pool.js';

const TOP_SIZE = 10;

export async function getLeaderboard(playerId: number) {
  // One query in three stages (WITH):
  //   best   — one row per player. DISTINCT ON (player_id) keeps the first row
  //            after ORDER BY, so "higher tier, then shorter time" leaves each
  //            personal best. GROUP BY + MIN picked tier and time separately and
  //            paired a tier-1 time with a tier-2 entry.
  //   ranked — RANK() is a window function (adds a value per row without merging
  //            them), so a player outside the top 10 gets a rank from the same
  //            query.
  //   final  — keeps the top ten and the player, and names them.
  //
  // The in-time test matches overtime in completeDungeon (now() > start_time +
  // time_limit). That function stamps end_time with the same transaction's now(),
  // so "not overtime" there is exactly end_time - start_time <= time_limit here;
  // if they disagreed, a run paid as in time could be missing from the ranking.
  //
  // RANK() so equal records share a rank (1, 2, 2, 4) instead of ROW_NUMBER()'s
  // arbitrary order. Ties are unlikely at microsecond stamps; the cost is that
  // two players at rank 10 make 11 rows.
  //
  // Showing player_id in the name is fine: the cookie's secret is guest_token.
  // `seconds` is ::float8 and `rank` ::int because pg returns numeric and bigint
  // (RANK()) as strings.
  const result = await pool.query<{ rank: number; name: string; bestTier: number; seconds: number; isYou: boolean }>(
    `WITH best AS (
       SELECT DISTINCT ON (r.player_id)
              r.player_id, r.tier, r.end_time - r.start_time AS duration
         FROM dungeon_run r
         JOIN dungeon_tier_template t ON t.tier = r.tier
        WHERE r.status = 'cleared'
          AND r.end_time - r.start_time <= t.time_limit
        ORDER BY r.player_id, r.tier DESC, duration
     ),
     ranked AS (
       SELECT player_id, tier, duration, RANK() OVER (ORDER BY tier DESC, duration) AS rank
         FROM best
     )
     SELECT ranked.rank::int AS rank,
            COALESCE(p.nickname, 'Guest #' || p.player_id) AS name,
            ranked.tier AS "bestTier",
            EXTRACT(EPOCH FROM ranked.duration)::float8 AS seconds,
            ranked.player_id = $1 AS "isYou"
       FROM ranked
       JOIN player p ON p.player_id = ranked.player_id
      WHERE ranked.rank <= $2 OR ranked.player_id = $1
      ORDER BY ranked.rank, ranked.player_id`,
    [playerId, TOP_SIZE],
  );

  // Both parts come from one result; two queries could straddle a new clear and
  // show ranks from different moments.
  //
  // `you` is filled whenever the player has an entry, even inside the top 10, and
  // null only when there is none. Null for "inside the top 10" would also mean
  // "no entry", forcing the screen to search top again. It decides via isYou
  // whether to draw the player separately.
  const top = result.rows.filter((row) => row.rank <= TOP_SIZE);
  const mine = result.rows.find((row) => row.isYou);

  return {
    top,
    you: mine ? { rank: mine.rank, bestTier: mine.bestTier, seconds: mine.seconds } : null,
  };
}
