import { lt } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AuthConfig } from "../shared/schemas";
import { account } from "./account";
import { admin } from "./admin";
import { authCapabilities, createDb, getAuth, type Bindings } from "./auth";
import { cspReport } from "./csp";
import { lists } from "./lists";
import { logError } from "./log";
import type { Env } from "./middleware";
import { session, verification } from "./schema";

export { ListRoom } from "./room";

const app = new Hono<Env>().basePath("/api");

// API responses are per-user and change often; never let browsers or proxies cache them.
// WebSocket upgrade responses (101) have immutable headers and must be left alone.
app.use("*", async (c, next) => {
  await next();
  if (c.res.status === 101) return;
  c.res = new Response(c.res.body, c.res);
  if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", "no-store");
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  // Keep in step with public/_headers, which covers static responses. Browsers ignore it over plain http.
  c.res.headers.set("Strict-Transport-Security", "max-age=604800");
});

app.notFound((c) => c.json({ error: "Not found" }, 404));

app.onError((err, c) => {
  // Hono's own rejections, such as a malformed JSON body (400).
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  logError("[api] unexpected error", err);
  return c.json({ error: "Something went wrong" }, 500);
});

// Per-IP, per-path limits on auth endpoints, checked before Better Auth (and its captcha check) runs.
// Endpoints that send email get the stricter limiter.
const SIGN_IN_PATHS = ["/sign-in/email", "/passkey/verify-authentication"];
const EMAIL_PATHS = ["/sign-up/email", "/sign-in/magic-link", "/request-password-reset", "/send-verification-email"];

// IPv6 clients usually control a whole /64, so key on its first four hextets. IPv4 and anything else pass through.
function rateLimitIp(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.split("::");
  const headParts = head ? head.split(":") : [];
  const tailParts = tail ? tail.split(":") : [];
  const fill = tail === undefined ? [] : Array<string>(Math.max(0, 8 - headParts.length - tailParts.length)).fill("0");
  return [...headParts, ...fill, ...tailParts]
    .slice(0, 4)
    .map((h) => h.toLowerCase().padStart(4, "0"))
    .join(":");
}

app.post("/auth/*", async (c, next) => {
  // Exact match is enough: Better Auth 404s variants like a trailing slash or "//".
  const path = c.req.path.slice("/api/auth".length);
  const limiter = SIGN_IN_PATHS.includes(path)
    ? c.env.AUTH_SIGN_IN_LIMIT
    : EMAIL_PATHS.includes(path)
      ? c.env.AUTH_EMAIL_LIMIT
      : null;
  if (limiter) {
    const ip = rateLimitIp(c.req.header("cf-connecting-ip") ?? "unknown");
    const { success } = await limiter.limit({ key: `${ip}:${path}` });
    if (!success) {
      return c.json({ code: "TOO_MANY_REQUESTS", message: "Too many attempts. Try again in a minute." }, 429);
    }
  }
  // Only a signed-in user may ask for a verification email (their own); never an anonymous caller.
  if (path === "/send-verification-email") {
    const session = await getAuth(c.env).auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ code: "UNAUTHORIZED", message: "Sign in first." }, 401);
  }
  await next();
});

app.all("/auth/*", async (c) => {
  const res = await getAuth(c.env).auth.handler(c.req.raw);
  // A banned user's magic link fails at session creation, which Better Auth returns as JSON, not a redirect.
  if (res.status === 403 && c.req.path === "/api/auth/magic-link/verify") {
    const body = (await res
      .clone()
      .json()
      .catch(() => null)) as { code?: string } | null;
    if (body?.code === "BANNED_USER") return c.redirect("/?error=BANNED_USER");
  }
  return res;
});

app.route("/csp-report", cspReport);

const api = app
  .get("/config", (c) => c.json(authCapabilities(c.env) satisfies AuthConfig))
  .route("/account", account)
  .route("/admin", admin)
  .route("/lists", lists);

export type ApiType = typeof api;

/** How long expired rows stay: the admin page's "Last seen" reads them. */
const EXPIRED_ROW_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

async function deleteExpiredRows(env: Bindings) {
  const db = createDb(env);
  const cutoff = new Date(Date.now() - EXPIRED_ROW_RETENTION_MS);
  await db.batch([
    db.delete(session).where(lt(session.expiresAt, cutoff)),
    db.delete(verification).where(lt(verification.expiresAt, cutoff)),
  ]);
}

export default {
  fetch: app.fetch,
  // Daily Cron Trigger (see wrangler.jsonc).
  scheduled: (_controller, env) => deleteExpiredRows(env),
} satisfies ExportedHandler<Bindings>;
