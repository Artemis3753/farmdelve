// Guest players: every visitor gets a player without logging in.
//
// Cookies and status codes are HTTP translation, done by requirePlayerMiddleware
// and POST /api/guest in app.ts. This file only touches the DB.

import pool from '../db/pool.js';

// Creates a new guest and returns its token. create_player() in schema.sql sets
// the starting state, the same function the seed uses, so guests and the dev
// player start alike.
//
// Two queries on purpose. A single
// "SELECT guest_token FROM player WHERE player_id = create_player()" would not
// see the new row (the outer SELECT reads the snapshot from statement start).
// Worse, a function in WHERE runs once per compared row, so with N players
// create_player() creates N more: on a table of 3, one run left 6 and returned 0
// rows, with no error.
//
// No transaction: the first statement is one atomic call and the second only
// reads.
export async function createGuest() {
  const created = await pool.query<{ player_id: number }>(
    'SELECT create_player() AS player_id',
  );

  // pg returns a UUID as a string, which is what a cookie value is.
  const result = await pool.query<{ guest_token: string }>(
    'SELECT guest_token FROM player WHERE player_id = $1',
    [created.rows[0].player_id],
  );
  return result.rows[0].guest_token;
}

// Finds a player by token and moves last_seen_at to now; null if none. Named
// touch, like the Unix command, because it is not read-only: the monthly cleanup
// reads this time to delete guests unseen for 30 days.
//
// One UPDATE ... RETURNING instead of SELECT then UPDATE, since every request
// passes through here and that would be two round trips each.
//
// The UUID shape is not checked here: 'abc' makes pg fail with 22P02 on the
// cast, so the middleware filters it first and answers 401.
export async function touchGuest(guestToken: string) {
  const result = await pool.query<{ player_id: number }>(
    `UPDATE player
        SET last_seen_at = now()
      WHERE guest_token = $1
      RETURNING player_id`,
    [guestToken],
  );

  // The cookie of a guest deleted by the cleanup lands here. "No such guest" is a
  // normal answer, so null instead of a throw; the middleware turns it into 401.
  if (result.rowCount === 0) {
    return null;
  }
  return result.rows[0].player_id;
}
