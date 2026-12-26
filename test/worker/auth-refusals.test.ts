import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { bindings, createUser, DAY, db, ownDb, request, type TestUser } from "./helpers";

// The client reads the status, code, message and redirect of Better Auth's refusals. These pin them down.

afterEach(() => vi.restoreAllMocks());

const PASSWORD = "correct-horse-battery";
const member = `${crypto.randomUUID()}@example.test`;
const banned = `${crypto.randomUUID()}@example.test`;
let user: TestUser;
let admin: TestUser;

/** Each call comes from its own IP, so the per-IP sign-in limits stay out of the way. */
const ip = () => ({ "cf-connecting-ip": `10.${crypto.getRandomValues(new Uint8Array(3)).join(".")}` });
type Options = Parameters<typeof request>[3];
const call = (who: TestUser | null, method: string, path: string, options: Options = {}) =>
  request(who, method, `/auth${path}`, { ...options, headers: { ...ip(), ...options.headers } });

async function refusal(response: Promise<Response>) {
  const res = await response;
  const text = await res.text();
  const { code = null, message = null } = text.startsWith("{") ? JSON.parse(text) : {};
  return [res.status, code, message, res.headers.get("location")];
}

const setBan = (email: string, on: boolean) =>
  db
    .prepare("UPDATE user SET banned = ?, ban_reason = 'x' WHERE email = ?")
    .bind(on ? 1 : 0, email)
    .run();

async function magicLink(email: string) {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await call(null, "POST", "/sign-in/magic-link", { body: { email, callbackURL: "/" } });
  const link = log.mock.calls
    .flat()
    .join(" ")
    .match(/\/api\/auth(\/magic-link\/verify\S+)/)![1]!;
  log.mockRestore();
  return link;
}

/** Starts a Google sign-in and returns what the callback needs. */
async function google() {
  const start = await call(null, "POST", "/sign-in/social", { body: { provider: "google", callbackURL: "/" } });
  const { url } = (await start.json()) as { url: string };
  const cookie = start.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { state: new URL(url).searchParams.get("state"), headers: { Cookie: cookie } };
}

const turnstile = () => ({ db: ownDb(), env: { TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" } });

beforeAll(async () => {
  for (const email of [member, banned]) {
    await call(null, "POST", "/sign-up/email", { body: { email, name: "Test", password: PASSWORD } });
  }
  await setBan(banned, true);
  [user, admin] = await Promise.all([createUser(), createUser({ role: "admin" })]);
  expect(bindings.TURNSTILE_SECRET_KEY).toBe("");
});

const signIn = (email: string, password: string, options?: Options) =>
  call(null, "POST", "/sign-in/email", { body: { email, password }, ...options });

const cases: Record<string, [run: () => Promise<Response>, expected: unknown[]]> = {
  "wrong password": [
    () => signIn(member, "wrong-password"),
    [401, "INVALID_EMAIL_OR_PASSWORD", "Invalid email or password", null],
  ],
  "unknown email": [
    () => signIn("nobody@example.test", PASSWORD),
    [401, "INVALID_EMAIL_OR_PASSWORD", "Invalid email or password", null],
  ],
  "banned user, password": [() => signIn(banned, PASSWORD), [403, "BANNED_USER", "Your account has been suspended.", null]],
  "banned user, magic link": [async () => call(null, "GET", await magicLink(banned)), [302, null, null, "/?error=BANNED_USER"]],
  "banned user, Google": [
    async () => {
      const { state, headers } = await google();
      const part = (v: unknown) => btoa(JSON.stringify(v)).replace(/=+$/, "");
      const idToken = `${part({ alg: "RS256" })}.${part({ sub: "banned", email: banned, email_verified: true, name: "B" })}.s`;
      await db.prepare("UPDATE user SET email_verified = 1 WHERE email = ?").bind(banned).run();
      vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
        Response.json({ access_token: "a", id_token: idToken, token_type: "Bearer" }),
      );
      return call(null, "GET", `/callback/google?code=c&state=${state}`, { headers });
    },
    [
      302,
      null,
      null,
      "http://localhost:5173/api/auth/error?error=BANNED_USER&error_description=Your+account+has+been+suspended.",
    ],
  ],
  "captcha missing": [() => signIn(member, PASSWORD, turnstile()), [400, "MISSING_RESPONSE", "Missing CAPTCHA response", null]],
  "captcha rejected": [
    () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ success: false, "error-codes": [] }));
      return signIn(member, PASSWORD, { ...turnstile(), headers: { "x-captcha-response": "bad" } });
    },
    [403, "VERIFICATION_FAILED", "Captcha verification failed", null],
  ],
  "expired magic link": [
    async () => {
      const link = await magicLink(member);
      await db
        .prepare("UPDATE verification SET expires_at = ?")
        .bind(Date.now() - DAY)
        .run();
      return call(null, "GET", link);
    },
    [302, null, null, "http://localhost:5173/?error=INVALID_TOKEN"],
  ],
  "made-up magic link": [
    () => call(null, "GET", "/magic-link/verify?token=nope&callbackURL=/"),
    [302, null, null, "http://localhost:5173/?error=INVALID_TOKEN"],
  ],
  "Google: user declined": [
    async () => {
      const { state, headers } = await google();
      return call(null, "GET", `/callback/google?error=access_denied&state=${state}`, { headers });
    },
    [302, null, null, "http://localhost:5173/api/auth/error?error=access_denied"],
  ],
  "Google: no state": [
    () => call(null, "GET", "/callback/google?code=c"),
    [302, null, null, "http://localhost:5173/api/auth/error?error=state_not_found"],
  ],
  "Google: unknown state": [
    () => call(null, "GET", "/callback/google?code=c&state=nope"),
    [302, null, null, "http://localhost:5173/api/auth/error?error=state_mismatch"],
  ],
  "Google: code refused": [
    async () => {
      const { state, headers } = await google();
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
      return call(null, "GET", `/callback/google?code=c&state=${state}`, { headers });
    },
    [302, null, null, "http://localhost:5173/api/auth/error?error=invalid_code"],
  ],
  "admin: signed out": [() => call(null, "POST", "/admin/ban-user", { body: { userId: user.id } }), [401, null, null, null]],
  "admin: not an admin": [
    () => call(user, "POST", "/admin/ban-user", { body: { userId: admin.id } }),
    [403, "YOU_ARE_NOT_ALLOWED_TO_BAN_USERS", "You are not allowed to ban users", null],
  ],
  "admin: remove, not an admin": [
    () => call(user, "POST", "/admin/remove-user", { body: { userId: admin.id } }),
    [403, "YOU_ARE_NOT_ALLOWED_TO_DELETE_USERS", "You are not allowed to delete users", null],
  ],
  "admin: unknown user": [
    () => call(admin, "POST", "/admin/ban-user", { body: { userId: "nope" } }),
    [404, "USER_NOT_FOUND", "User not found", null],
  ],
  "admin: ban yourself": [
    () => call(admin, "POST", "/admin/ban-user", { body: { userId: admin.id } }),
    [400, "YOU_CANNOT_BAN_YOURSELF", "You cannot ban yourself", null],
  ],
  "admin: disabled endpoint": [() => call(admin, "POST", "/admin/create-user", { body: {} }), [404, null, null, null]],
  "sign-up: email taken": [
    () => call(null, "POST", "/sign-up/email", { body: { email: member, name: "T", password: PASSWORD } }),
    [422, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", "User already exists. Use another email.", null],
  ],
  "sign-up: short password": [
    () => call(null, "POST", "/sign-up/email", { body: { email: "new@example.test", name: "T", password: "short" } }),
    [400, "PASSWORD_TOO_SHORT", "Password too short", null],
  ],
  "reset password: bad token": [
    () => call(null, "POST", "/reset-password", { body: { newPassword: PASSWORD, token: "nope" } }),
    [400, "INVALID_TOKEN", "Invalid token", null],
  ],
  "change password: signed out": [
    () => call(null, "POST", "/change-password", { body: { currentPassword: PASSWORD, newPassword: PASSWORD } }),
    [401, "UNAUTHORIZED", "Unauthorized", null],
  ],
  "untrusted redirect": [
    () => call(null, "POST", "/sign-in/social", { body: { provider: "google", callbackURL: "https://evil.example" } }),
    [403, "INVALID_CALLBACK_URL", "Invalid callbackURL", null],
  ],
  "missing fields": [
    () => call(null, "POST", "/sign-in/email", { body: {} }),
    [
      400,
      "VALIDATION_ERROR",
      "[body.email] Invalid input: expected string, received undefined; [body.password] Invalid input: expected string, received undefined",
      null,
    ],
  ],
  "malformed JSON": [
    () => call(null, "POST", "/sign-in/email", { rawBody: "{nope" }),
    [400, "BAD_REQUEST", "Invalid JSON in request body", null],
  ],
  "unknown endpoint": [() => call(null, "GET", "/nope"), [404, null, null, null]],
};

it.each(Object.entries(cases))("%s", async (_name, [run, expected]) => {
  expect(await refusal(run())).toEqual(expected);
});
