// Discarding gear from the bag. There is no "is it equipped?" check before the
// DELETE: player_gear_slot.gear_instance_id references gear_instance, so
// PostgreSQL itself refuses to delete a gear that sits in a slot (23503). One
// statement does the check and the delete, so nothing can change in between.

import pool from '../db/pool.js';
import { isForeignKeyViolation, serviceError } from './errors.js';

export async function discardGear(playerId: number, gearInstanceId: number) {
  let deleted;
  try {
    // player_id in the WHERE so another player's gear matches no row.
    deleted = await pool.query(
      `DELETE FROM gear_instance
        WHERE gear_instance_id = $1 AND player_id = $2`,
      [gearInstanceId, playerId],
    );
  } catch (err) {
    // Equipped. Also what a race with equipGear looks like: equip won, so the
    // gear is in a slot by the time the DELETE runs.
    if (isForeignKeyViolation(err)) {
      throw serviceError(409, 'gear_equipped');
    }
    throw err;
  }

  // Missing and someone else's gear get the same 404, as in equipping.
  if (deleted.rowCount === 0) {
    throw serviceError(404, 'gear_not_found');
  }

  return { gearInstanceId };
}
