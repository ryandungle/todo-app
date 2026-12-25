import { DrizzleQueryError } from "drizzle-orm";

/** The failed query behind an error, if there is one. Better Auth may pass it on as the cause of its own error. */
function failedQuery(err: unknown): DrizzleQueryError | null {
  if (err instanceof DrizzleQueryError) return err;
  return err instanceof Error && err.cause ? failedQuery(err.cause) : null;
}

/** Drizzle puts a failed query's values (todo titles, tokens, password hashes) in its error, so only the SQL and the reason are kept. */
function withoutValues(value: unknown): unknown[] {
  const failed = failedQuery(value);
  if (!failed) return [value];
  return [...(failed === value ? [] : [String(value)]), failed.query, failed.cause];
}

export function logError(label: string, err: unknown): void {
  console.error(label, ...withoutValues(err));
}

/** Better Auth's log handler. It logs whole errors, and sometimes passes one as the message. */
export function logAuth(level: "debug" | "info" | "warn" | "error", ...values: unknown[]): void {
  console[level]("[Better Auth]", ...values.flatMap(withoutValues));
}
