// Equipping gear. Unlike upgrading (dice and burned materials, so a
// transaction), this only changes what one slot holds.
//
// Two rules shape the code:
//   - The client never chooses the slot. It sends a gear id and the slot is read
//     from gear_template; otherwise "scythe on the head" would be a valid
//     request.
//   - There is no unequip. Players start with default armor, so a slot is never
//     empty and "entering a dungeon with no weapon" cannot happen. Equipped gear
//     cannot be discarded either (see discard.ts), so a slot never points at
//     nothing.

import pool from '../db/pool.js';
import { isForeignKeyViolation, serviceError } from './errors.js';

// The return type is inferred from the return statement below.
export async function equipGear(playerId: number, gearInstanceId: number) {
  // One query checks the gear exists, is this player's, and which slot it goes
  // in (`slot` lives only in gear_template, hence the JOIN).
  //
  // The generic is a promise about the returned columns: pg defaults to `any`,
  // which turns off checking, and with it tsc catches typos after the query. It
  // is not checked at runtime, so the SELECT and this shape are kept in step by
  // hand; runtime validation (zod) is too heavy for this size.
  //
  // `slot` is string, not a union, since it is passed straight into the UPDATE
  // without branching; the CHECK in schema.sql limits the values.
  const found = await pool.query<{ slot: string }>(
    `SELECT t.slot
       FROM gear_instance i
       JOIN gear_template t ON i.gear_template_id = t.gear_template_id
      WHERE i.gear_instance_id = $1 AND i.player_id = $2`,
    [gearInstanceId, playerId],
  );

  // Missing and someone else's gear get the same 404, as in upgrading, so the
  // id's existence does not leak.
  if (found.rowCount === 0) {
    throw serviceError(404, 'gear_not_found');
  }

  const { slot } = found.rows[0];

  // The primary key is (player_id, slot), so both must match; player_id alone
  // would overwrite all five slots and trip the UNIQUE on gear_instance_id.
  //
  // The replaced gear needs no move: once overwritten it is in no slot, which is
  // what "in the bag" means, so there is no bag table.
  //
  // No transaction: the only write is this one atomic UPDATE. The race with
  // discardGear is left to the foreign key: if the gear was discarded after the
  // SELECT above, the UPDATE fails with 23503, which is the same answer as
  // "never existed".
  try {
    await pool.query(
      `UPDATE player_gear_slot
          SET gear_instance_id = $1
        WHERE player_id = $2 AND slot = $3`,
      [gearInstanceId, playerId, slot],
    );
  } catch (err) {
    if (isForeignKeyViolation(err)) {
      throw serviceError(404, 'gear_not_found');
    }
    throw err;
  }

  // Only the changed slot goes back; the client swaps that slot in `equipped`.
  return { slot, gearInstanceId };
}
