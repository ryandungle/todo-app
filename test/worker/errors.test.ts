import { afterEach, expect, it, vi } from "vitest";
import { count, createList, createTodo, createUser, db, raceBefore, request, send } from "./helpers";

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

/** A value the way the console prints it: an error with its stack, its own fields and its causes. */
const printed = (value: unknown): string => {
  if (value instanceof Error) {
    return [value.stack, value.message, JSON.stringify(value), value.cause ? printed(value.cause) : ""].join(" ");
  }
  return typeof value === "string" ? value : JSON.stringify(value);
};

const logged = (...spies: { mock: { calls: unknown[][] } }[]) =>
  spies.flatMap((spy) => spy.mock.calls.flat().map(printed)).join("\n");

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

const PASSWORD = "a-long-enough-password";
const signUp = (email: string, database?: D1Database) =>
  send(null, "POST", "/auth/sign-up/email", { body: { email, name: "Secret Name", password: PASSWORD }, db: database });

/** Runs a Google sign-in for `email`, with `database` used for the callback. */
async function googleCallback(email: string, database: D1Database) {
  const start = await request(null, "POST", "/auth/sign-in/social", { body: { provider: "google", callbackURL: "/" } });
  const { url } = (await start.json()) as { url: string };
  const cookie = start.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const part = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, "");
  const idToken = `${part({ alg: "RS256" })}.${part({ sub: email, email, email_verified: true, name: "Secret Name" })}.s`;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({ access_token: "google-access-token", id_token: idToken, token_type: "Bearer" }),
  );
  const path = `/auth/callback/google?code=c&state=${new URL(url).searchParams.get("state")}`;
  return send(null, "GET", path, { headers: { Cookie: cookie }, db: database });
}

type Failure = [
  name: string,
  query: RegExp,
  run: (email: string, database: D1Database) => Promise<{ status: number }>,
  status: number,
];

it.each<Failure>([
  ["saving a new password", /^insert into "account"/i, signUp, 500],
  ["creating a user", /^insert into "user"/i, signUp, 422],
  ["creating a session", /^insert into "session"/i, signUp, 500],
  [
    "looking up an email at sign-in",
    /from "user"/i,
    (email, database) => send(null, "POST", "/auth/sign-in/email", { body: { email, password: PASSWORD }, db: database }),
    500,
  ],
  ["looking up a Google account", /from "account"/i, googleCallback, 302],
  ["saving Google tokens", /^insert into "account"/i, googleCallback, 302],
  [
    "looking up a magic link",
    /"verification"/i,
    (email, database) => send(null, "GET", `/auth/magic-link/verify?token=${email}&callbackURL=/`, { db: database }),
    500,
  ],
])("Better Auth logs no values when %s fails", async (_name, query, run, status) => {
  const spies = (["error", "warn", "info", "log", "debug"] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => undefined),
  );
  const email = `secret-${crypto.randomUUID()}@example.test`;
  const failing = raceBefore(query, () => Promise.reject(new Error("disk on fire")));
  const res = await run(email, failing);
  const output = logged(...spies.slice(0, 3));
  vi.restoreAllMocks();

  expect(res.status).toBe(status);
  expect(output).toContain("disk on fire");
  for (const secret of ["params", email, "Secret Name", "google-access-token"]) expect(output).not.toContain(secret);
});

it.each([
  ["/lists", { error: "Something went wrong" }],
  ["/auth/get-session", { code: "FAILED_TO_GET_SESSION", message: "Failed to get session" }],
])("GET %s logs no session token when the session lookup fails", async (path, body) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const user = await createUser();
  const token = user.cookie.split("=")[1]!.split(".")[0]!;
  const failing = raceBefore(/from "session"/i, () => Promise.reject(new Error("disk on fire")));
  expect(await send(user, "GET", path, { db: failing })).toEqual({ status: 500, body });
  expect(logged(log)).toContain("disk on fire");
  expect(logged(log)).not.toContain(token);
});
