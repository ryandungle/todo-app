import { DrizzleQueryError } from "drizzle-orm";

/** Logs an error. Drizzle puts a failed query's values (todo titles, password hashes) in its message, so those are left out. */
export function logError(label: string, err: unknown): void {
  if (err instanceof DrizzleQueryError) console.error(label, err.query, err.cause);
  else console.error(label, err);
}
