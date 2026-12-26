import { afterEach, expect, it, vi } from "vitest";
import { createUser, db, request, send } from "./helpers";

afterEach(() => vi.restoreAllMocks());

const LONG = "x".repeat(81);
const tooLong = { status: 400, body: expect.objectContaining({ message: "Name must be 80 characters or fewer" }) };
const nameOf = (email: string) => db.prepare("SELECT name FROM user WHERE email = ?").bind(email).first("name");

it("rejects an over-long name on profile update and accepts 80 characters", async () => {
  const user = await createUser();
  const before = await nameOf(user.email);
  expect(await send(user, "POST", "/auth/update-user", { body: { name: LONG } })).toEqual(tooLong);
  expect(await nameOf(user.email)).toBe(before);
  expect((await send(user, "POST", "/auth/update-user", { body: { name: LONG.slice(1) } })).status).toBe(200);
  expect(await nameOf(user.email)).toBe(LONG.slice(1));
});

it("rejects an over-long name on email sign-up", async () => {
  const email = `${crypto.randomUUID()}@example.test`;
  const body = { email, password: crypto.randomUUID(), name: LONG };
  expect(await send(null, "POST", "/auth/sign-up/email", { body })).toEqual(tooLong);
  expect(await nameOf(email)).toBeNull();
});

/** Signs in through Google with `name` on the profile and returns the stored name. */
async function googleSignUp(name: string) {
  const email = `${crypto.randomUUID()}@example.test`;
  const start = await request(null, "POST", "/auth/sign-in/social", { body: { provider: "google", callbackURL: "/" } });
  const { url } = (await start.json()) as { url: string };
  const cookie = start.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

  // Google's token endpoint is the only outside call; the profile travels in the ID token it returns.
  const encode = (value: unknown) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
  const profile = { sub: crypto.randomUUID(), email, email_verified: true, name };
  const idToken = `${encode({ alg: "RS256" })}.${encode(profile)}.sig`;
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json({ access_token: "a", id_token: idToken, token_type: "Bearer" }));

  const state = new URL(url).searchParams.get("state");
  const res = await request(null, "GET", `/auth/callback/google?code=c&state=${state}`, { headers: { Cookie: cookie } });
  expect(fetchMock).toHaveBeenCalledOnce();
  expect([res.status, res.headers.get("location")]).toEqual([302, "/"]);
  return nameOf(email);
}

it("cuts an over-long name from Google instead of blocking the sign-in", async () => {
  expect(await googleSignUp(LONG)).toBe(LONG.slice(1));
});

it.each([
  ["a surrogate pair", "😀"],
  ["a joined family emoji", "👨‍👩‍👧"],
  ["a flag", "🇻🇳"],
  ["a combining accent", "e\u0301"],
])("never cuts through %s", async (_what, character) => {
  // One code unit of room left, so the character does not fit and must go entirely.
  expect(await googleSignUp(`${"x".repeat(79)}${character}`)).toBe("x".repeat(79));
  vi.restoreAllMocks();
  // Exactly enough room: it stays, and only what follows is cut.
  const fits = `${"x".repeat(80 - character.length)}${character}`;
  expect(await googleSignUp(`${fits}yz`)).toBe(fits);
});

it("cuts an over-long name from a magic-link sign-up", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const email = `${crypto.randomUUID()}@example.test`;
  const sent = await send(null, "POST", "/auth/sign-in/magic-link", { body: { email, name: LONG, callbackURL: "/" } });
  expect(sent.status).toBe(200);
  // In development the emailed link is printed to the log.
  const link = log.mock.calls
    .flat()
    .join(" ")
    .match(/http\S+\/api(\/auth\/magic-link\/verify\S+)/)![1]!;
  const res = await request(null, "GET", link);
  expect([res.status, res.headers.get("location")]).toEqual([302, "http://localhost:5173/"]);
  expect(await nameOf(email)).toBe(LONG.slice(1));
});
