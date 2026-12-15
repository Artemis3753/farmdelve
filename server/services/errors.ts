import { DatabaseError } from 'pg';

// How a service tells its route which status code to answer with. A service only
// throws an error carrying the code; res.status() stays in the route, so services
// know nothing about HTTP.

// A class, not an Error with bolted-on fields: under strict TS the caught `err`
// is `unknown`, so a route must check at runtime that a service threw it on
// purpose. `err instanceof ServiceError` is that check; a type forced with `as`
// could not tell them apart.
export class ServiceError extends Error {
  status: number;
  // `reason`, not `code`: pg errors already use `code` for the SQLSTATE
  // ('23514').
  reason: string;
  // Optional, put in the response body as is so the client can show why ("needs
  // 3, has 1"). The shape varies per error, hence `unknown`; the route never
  // looks inside.
  details: unknown;

  constructor(status: number, reason: string, details?: unknown) {
    super(reason);
    this.status = status;
    this.reason = reason;
    this.details = details;
  }
}

// A function so the many `serviceError(404, 'player_not_found')` call sites stay
// as they are.
export function serviceError(status: number, reason: string, details?: unknown): ServiceError {
  return new ServiceError(status, reason, details);
}

// True when PostgreSQL rejected a write because of a foreign key (SQLSTATE
// 23503). Checked with `instanceof` for the same reason as ServiceError: a caught
// `err` is `unknown`, and reading `.code` off it needs proof it is a pg error.
export function isForeignKeyViolation(err: unknown): boolean {
  return err instanceof DatabaseError && err.code === '23503';
}
