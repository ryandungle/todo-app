import { createScheduledController } from "cloudflare:test";
import { expect, it } from "vitest";
import worker from "../../src/worker/index";
import { bindings, createUser, DAY, db } from "./helpers";

it("deletes sessions and verifications that expired more than 30 days ago, and nothing else", async () => {
  const user = await createUser();
  const now = Date.now();
  const rows = [
    ["old", now - 31 * DAY],
    ["recent", now - 29 * DAY],
    ["live", now + DAY],
  ] as const;
  await db.batch(
    rows.flatMap(([id, expiresAt]) => [
      db
        .prepare("INSERT INTO session (id, user_id, token, expires_at, created_at, updated_at) VALUES (?1, ?2, ?1, ?3, 0, 0)")
        .bind(id, user.id, expiresAt),
      db
        .prepare(
          "INSERT INTO verification (id, identifier, value, expires_at, created_at, updated_at) VALUES (?1, ?1, 'x', ?2, 0, 0)",
        )
        .bind(id, expiresAt),
    ]),
  );

  await worker.scheduled(createScheduledController(), bindings);

  for (const table of ["session", "verification"]) {
    const left = await db.prepare(`SELECT id FROM ${table} WHERE id IN ('old', 'recent', 'live') ORDER BY id`).all();
    expect([table, left.results.map((r) => r.id)]).toEqual([table, ["live", "recent"]]);
  }
});
