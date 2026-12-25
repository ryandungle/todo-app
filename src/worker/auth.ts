import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, captcha, magicLink } from "better-auth/plugins";
import { waitUntil } from "cloudflare:workers";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { emailTemplates, sendEmail } from "./email";
import { notifyRoom } from "./middleware";
import type { ListRoom } from "./room";
import * as schema from "./schema";

export type Bindings = {
  DB: D1Database;
  LIST_ROOM: DurableObjectNamespace<ListRoom>;
  ENVIRONMENT: "development" | "production";
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  AUTH_SIGN_IN_LIMIT: RateLimit;
  AUTH_EMAIL_LIMIT: RateLimit;
};

/** Auth endpoints (relative to /api/auth) that must carry a valid Turnstile token: password sign-in, account creation + anything that sends email to an arbitrary address. */
const CAPTCHA_ENDPOINTS = ["/sign-in/email", "/sign-up/email", "/sign-in/magic-link", "/request-password-reset"];

export function createDb(env: Bindings) {
  return drizzle(env.DB, { schema });
}

export type Db = ReturnType<typeof createDb>;

export async function createPersonalList(db: Db, userId: string) {
  const now = Date.now();
  const id = crypto.randomUUID();
  await db.batch([
    db.insert(schema.list).values({ id, name: "Personal", ownerId: userId, createdAt: now }),
    db.insert(schema.listMember).values({ listId: id, userId, role: "owner", createdAt: now }),
  ]);
  return id;
}

/** Which optional sign-in methods are configured. Exposed to the client via /api/config. */
export function authCapabilities(env: Bindings) {
  const turnstile = Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);
  const email = env.ENVIRONMENT !== "production" || Boolean(env.RESEND_API_KEY);
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    magicLink: email,
    passwordReset: email,
    passkey: true,
    // Site key is public; the client needs it to render the widget.
    turnstileSiteKey: turnstile ? env.TURNSTILE_SITE_KEY! : null,
  };
}

export function createAuth(env: Bindings, db: Db) {
  const caps = authCapabilities(env);

  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: {
      enabled: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(env, emailTemplates.resetPassword(user.email, url));
      },
    },
    emailVerification: {
      // Verified emails are what keep a password account safe from being overridden by a
      // later magic-link sign-in (Better Auth strips passwords on *unverified* accounts).
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        // Verification is optional, so never let a mail failure break sign-up.
        await sendEmail(env, emailTemplates.verifyEmail(user.email, url)).catch((err) =>
          console.error("[verify-email] send failed", err),
        );
      },
    },
    socialProviders: caps.google
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
            prompt: "select_account",
          },
        }
      : {},
    plugins: [
      ...(caps.turnstileSiteKey
        ? [
            captcha({
              provider: "cloudflare-turnstile",
              secretKey: env.TURNSTILE_SECRET_KEY!,
              endpoints: CAPTCHA_ENDPOINTS,
            }),
          ] as const
        : ([] as const)),
      magicLink({
        expiresIn: 60 * 15,
        sendMagicLink: async ({ email, url }) => {
          await sendEmail(env, emailTemplates.magicLink(email, url));
        },
      }),
      passkey({
        rpID: new URL(env.BETTER_AUTH_URL).hostname,
        rpName: "TaskFlow",
        origin: new URL(env.BETTER_AUTH_URL).origin,
      }),
      // Adds user.role / ban fields. A banned user can't start a session; banning also deletes their sessions.
      admin({ bannedUserMessage: "Your account has been suspended." }),
    ],
    user: {
      additionalFields: {
        // Max lists the user may own. Only admins change it (via /api/admin), never the user.
        listQuota: { type: "number", required: true, defaultValue: 5, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Magic-link sign-ups have no name; derive one from the email so the UI never shows a blank.
          before: async (user) => ({
            data: { ...user, name: user.name?.trim() || user.email.split("@")[0] },
          }),
          after: async (user) => {
            await createPersonalList(db, user.id);
          },
        },
        delete: {
          // Shared lists outlive their owner: each goes to the member who joined first (rowid breaks ties).
          // Lists with no other members are left to the cascade, which deletes them with their todos.
          before: async (user) => {
            const others = await db
              .select({ listId: schema.listMember.listId, userId: schema.listMember.userId })
              .from(schema.listMember)
              .innerJoin(schema.list, eq(schema.list.id, schema.listMember.listId))
              .where(and(eq(schema.list.ownerId, user.id), ne(schema.listMember.userId, user.id)))
              .orderBy(asc(schema.listMember.createdAt), sql`"list_member".rowid`);
            const heirs = others.filter((m, i) => others.findIndex((o) => o.listId === m.listId) === i);
            if (heirs.length === 0) return;

            const [first, ...rest] = heirs.flatMap(({ listId, userId }) => [
              // Only hand over if the heir is still a member when the batch runs.
              db
                .update(schema.list)
                .set({ ownerId: userId })
                .where(
                  and(
                    eq(schema.list.id, listId),
                    sql`EXISTS (SELECT 1 FROM ${schema.listMember} WHERE ${schema.listMember.listId} = ${listId} AND ${schema.listMember.userId} = ${userId})`,
                  ),
                ),
              db
                .update(schema.listMember)
                .set({ role: "owner" })
                .where(and(eq(schema.listMember.listId, listId), eq(schema.listMember.userId, userId))),
              // The departing owner leaves the list, so no stale owner row remains.
              db
                .delete(schema.listMember)
                .where(and(eq(schema.listMember.listId, listId), eq(schema.listMember.userId, user.id))),
            ]);
            await db.batch([first!, ...rest]);

            for (const { listId } of heirs) {
              notifyRoom(env, { waitUntil }, { type: "members", listId });
              notifyRoom(env, { waitUntil }, { type: "list", listId });
            }
          },
        },
      },
    },
    advanced: {
      database: { validateSchema: false },
      // Cloudflare sets cf-connecting-ip to the real client; x-forwarded-for (the default) can be spoofed.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    // Admin plugin endpoints the app doesn't use. Ban, unban, set-role and remove-user stay open.
    disabledPaths: [
      "/admin/impersonate-user",
      "/admin/stop-impersonating",
      "/admin/set-user-password",
      "/admin/create-user",
      "/admin/update-user",
      "/admin/list-users",
      "/admin/list-user-sessions",
      "/admin/revoke-user-session",
      "/admin/revoke-user-sessions",
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];

let cached: { db: D1Database; auth: Auth; drizzle: Db } | undefined;

export function getAuth(env: Bindings) {
  if (cached?.db !== env.DB) {
    const drizzleDb = createDb(env);
    cached = { db: env.DB, drizzle: drizzleDb, auth: createAuth(env, drizzleDb) };
  }
  return cached;
}
