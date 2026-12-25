import { isAPIError } from "better-auth/api";
import { Hono } from "hono";
import { setPasswordSchema } from "../shared/schemas";
import { getAuth } from "./auth";
import { requireSession, type Env } from "./middleware";
import { validateJson } from "./validate";

export const account = new Hono<Env>()
  .use("*", requireSession)
  // Lets users who signed up via Google or magic link add a password.
  // Better Auth only exposes setPassword server-side; users who already have a
  // password must use /api/auth/change-password (which checks the current one).
  .post("/password", validateJson(setPasswordSchema), async (c) => {
    const { auth } = getAuth(c.env);
    const { newPassword } = c.req.valid("json");
    try {
      await auth.api.setPassword({ body: { newPassword }, headers: c.req.raw.headers });
    } catch (err) {
      // Better Auth refuses with an APIError, such as when a password already exists. Anything else is ours to hide.
      if (!isAPIError(err)) throw err;
      return c.json({ error: err.message }, 400);
    }
    return c.json({ ok: true });
  });
