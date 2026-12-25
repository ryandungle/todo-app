import { afterEach, expect, it, vi } from "vitest";
import { count, createList, createTodo, createUser, db, raceBefore, send } from "./helpers";

afterEach(() => vi.restoreAllMocks());

it("returns the first validation message as { error } on every validated route", async () => {
  const user = await createUser({ role: "admin" });
  const listId = await createList(user);
  const todoId = await createTodo(listId);
  const cases = [
    ["POST", "/lists", { name: " " }, "List name can't be empty"],
    ["POST", "/lists/with-todos", { name: "A", titles: [] }, "Pick at least one item"],
    ["PATCH", `/lists/${listId}`, { name: "x".repeat(61) }, "List name must be 60 characters or fewer"],
    ["POST", `/lists/${listId}/merge`, { sourceListIds: [] }, "Pick at least one list"],
    ["POST", `/lists/${listId}/transfer`, { userId: "" }, expect.any(String)],
    ["POST", `/lists/${listId}/members`, { email: "nope" }, "Enter a valid email address"],
    ["POST", `/lists/${listId}/todos`, { title: "" }, "Title can't be empty"],
    ["PATCH", `/lists/${listId}/todos/${todoId}`, {}, "Provide at least one field to update"],
    ["POST", `/lists/${listId}/todos/${todoId}/move`, { toListId: "" }, expect.any(String)],
    ["PATCH", `/admin/users/${user.id}/quota`, { listQuota: -1 }, expect.any(String)],
    ["POST", "/account/password", { newPassword: "short" }, "Password must be at least 8 characters"],
  ] as const;
  for (const [method, path, body, error] of cases) {
    const res = await send(user, method, path, { body });
    expect([path, res]).toEqual([path, { status: 400, body: { error } }]);
  }
});

it("returns { error } with 400 for malformed JSON", async () => {
  const user = await createUser();
  const res = await send(user, "POST", "/lists", { rawBody: "{nope" });
  expect(res).toEqual({ status: 400, body: { error: expect.any(String) } });
});

it("logs unexpected errors and hides them behind a generic 500", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const user = await createUser();
  const broken = {
    prepare: (query: string) => {
      if (query.includes("list_member")) throw new Error("secret detail");
      return db.prepare(query);
    },
  } as D1Database;
  const res = await send(user, "GET", "/lists/overview", { db: broken });
  expect(res).toEqual({ status: 500, body: { error: "Something went wrong" } });
  expect(log.mock.calls.flat().map(String).join(" ")).toContain("secret detail");
});

/** Everything written to the console, with errors expanded the way Workers logs print them. */
const logged = (...spies: { mock: { calls: unknown[][] } }[]) =>
  spies
    .flatMap((spy) => spy.mock.calls.flat())
    .map((value) => {
      if (value instanceof Error) return `${value.stack} ${value.message} ${String(value.cause)}`;
      return typeof value === "string" ? value : JSON.stringify(value);
    })
    .join("\n");

it("logs a failed query without its parameters", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const user = await createUser();
  const listId = await createList(user);
  const failing = raceBefore(/^insert into "todos"/i, () => Promise.reject(new Error("disk on fire")));
  const res = await send(user, "POST", `/lists/${listId}/todos`, { body: { title: "my private todo" }, db: failing });
  expect(res).toEqual({ status: 500, body: { error: "Something went wrong" } });
  expect(logged(log)).toContain("disk on fire");
  expect(logged(log)).toContain('insert into "todos"');
  expect(logged(log)).not.toContain("my private todo");
});

it("never returns or logs database details when setting a password fails", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const user = await createUser();
  const failing = raceBefore(/^insert into "account"/i, () => Promise.reject(new Error("disk on fire")));
  const body = { newPassword: "a-long-enough-password" };
  const res = await send(user, "POST", "/account/password", { body, db: failing });
  expect(res).toEqual({ status: 500, body: { error: "Something went wrong" } });
  expect(logged(log)).toContain("disk on fire");
  expect(logged(log)).not.toContain("params:");
  expect(logged(log)).not.toContain(user.id);

  // Better Auth's own refusals still reach the user.
  expect((await send(user, "POST", "/account/password", { body })).status).toBe(200);
  const again = await send(user, "POST", "/account/password", { body });
  expect(again).toEqual({ status: 400, body: { error: expect.stringMatching(/password/i) } });
  expect(await count("account WHERE user_id = ?", user.id)).toBe(1);
});

it("leaves Better Auth's own error responses alone", async () => {
  const res = await send(null, "POST", "/auth/sign-in/email", { body: {} });
  expect(res.status).toBe(400);
  expect(res.body).toMatchObject({ code: "VALIDATION_ERROR", message: expect.any(String) });
});
