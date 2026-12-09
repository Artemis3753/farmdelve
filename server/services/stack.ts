// Spending and adding to the bag (player_stack). Upgrading, planting and
// crafting all walk the same three branches (short / exactly enough / some left),
// so they live here; gainStack is the opposite direction.
//
// No transaction is opened here. `client` is a parameter so these calls commit or
// roll back with the caller's transaction; a pool.connect() in here would be a
// separate one, and a rolled-back upgrade would leave the material spent.
//
// The types enforce this: `client` is a PoolClient, so passing `pool` by mistake
// fails the build (pool has query() but not release()). Calling through pool
// would borrow a connection per statement and run outside the transaction.

// import type: PoolClient is only a type, so nothing from pg loads at runtime.
import type { PoolClient } from 'pg';
import { serviceError } from './errors.js';

// Locks one kind of material, checks it, and spends it. Returns the count left so
// the response can carry it.
export async function spendStack(
  client: PoolClient,
  playerId: number,
  stackTemplateId: number,
  need: number,
) {
  // FOR UPDATE holds the row until the transaction ends, so a concurrent request
  // waits here and cannot slip in between the check and the subtract (a
  // double-clicked button never counts the same material twice). It does not
  // block a legitimate second spend; stopping double clicks is the client's
  // busy flag.
  const held = await client.query<{ amount: number }>(
    `SELECT amount FROM player_stack
      WHERE player_id = $1 AND stack_template_id = $2
      FOR UPDATE`,
    [playerId, stackTemplateId],
  );

  // No row means 0: CHECK (amount > 0) forbids a row of 0, so used-up material
  // is a missing row. The `?.` is for that real case; TS thinks rows[0] always
  // exists (noUncheckedIndexedAccess is off).
  const amount = held.rows[0]?.amount ?? 0;

  // need and held are in details at no cost (already read), so the 409 can say
  // "needs 3, has 1".
  if (amount < need) {
    throw serviceError(409, 'insufficient_materials', {
      stackTemplateId,
      need,
      held: amount,
    });
  }

  // Spending everything: an UPDATE to 0 would violate CHECK (amount > 0), so the
  // row is deleted.
  if (amount === need) {
    await client.query(
      `DELETE FROM player_stack
        WHERE player_id = $1 AND stack_template_id = $2`,
      [playerId, stackTemplateId],
    );
    return 0;
  }

  await client.query(
    `UPDATE player_stack SET amount = amount - $3
      WHERE player_id = $1 AND stack_template_id = $2`,
    [playerId, stackTemplateId, need],
  );

  return amount - need;
}

// Adds one kind of material to the bag; returns the count after. No FOR UPDATE,
// unlike spendStack: spending is read, decide, subtract, so something could slip
// in between, while adding is one statement, which is atomic.
export async function gainStack(
  client: PoolClient,
  playerId: number,
  stackTemplateId: number,
  gain: number,
) {
  // ON CONFLICT fires on the primary key (player_id, stack_template_id), i.e.
  // when the player already holds this material; EXCLUDED.amount is the $3 being
  // added. No WHERE: it only touches the row that collided.
  const row = await client.query<{ amount: number }>(
    `INSERT INTO player_stack (player_id, stack_template_id, amount)
          VALUES ($1, $2, $3)
     ON CONFLICT (player_id, stack_template_id)
     DO UPDATE SET amount = player_stack.amount + EXCLUDED.amount
       RETURNING amount`,
    [playerId, stackTemplateId, gain],
  );

  // RETURNING gives the resulting row from either branch.
  return row.rows[0].amount;
}
