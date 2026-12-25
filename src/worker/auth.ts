import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { admin, captcha, magicLink } from "better-auth/plugins";
import { waitUntil } from "cloudflare:workers";
import { and, eq, sql, type AnyColumn } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { MAX_NAME_LENGTH } from "../shared/schemas";
import { emailTemplates, sendEmail } from "./email";
import { logAuth, logError } from "./log";
import { closeSockets, notifyRoom } from "./middleware";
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

/** Gives a user who belongs to no list a "Personal" one. Does nothing if they have any, so racing calls create only one. */
export async function createPersonalList(db: Db, userId: string) {
  const { list, listMember } = schema;
  const now = Date.now();
  const id = crypto.randomUUID();
  await db.batch([
    // Drizzle inserts every column in schema order here, so each SELECT lists them all.
    db
      .insert(list)
      .select(
        sql`SELECT ${id}, 'Personal', ${userId}, ${now} WHERE NOT EXISTS (SELECT 1 FROM ${listMember} WHERE ${listMember.userId} = ${userId})`,
      ),
    db.insert(listMember).select(sql`SELECT id, owner_id, 'owner', created_at, NULL FROM ${list} WHERE ${list.id} = ${id}`),
  ]);
}

function rejectLongName(name: string | undefined) {
  if (name && name.length > MAX_NAME_LENGTH) {
    throw new APIError("BAD_REQUEST", { message: `Name must be ${MAX_NAME_LENGTH} characters or fewer` });
  }
}

/** Cuts a name to the limit without splitting a visible character (an emoji can span many code units). */
function fitName(name: string): string {
  let fitted = "";
  for (const { segment } of new Intl.Segmenter().segment(name)) {
    if (fitted.length + segment.length > MAX_NAME_LENGTH) break;
    fitted += segment;
  }
  // Only empty if the first "character" alone is over the limit, such as a letter with 80 accents.
  return fitted || name.slice(0, MAX_NAME_LENGTH);
}

/** Closes the user's sockets on every list they belong to. */
async function closeUserSockets(env: Bindings, db: Db, userId: string) {
  const { listMember } = schema;
  const rows = await db.select({ listId: listMember.listId }).from(listMember).where(eq(listMember.userId, userId));
  for (const { listId } of rows) closeSockets(env, { waitUntil }, listId, userId);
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
    // Both keep the values of a failed query out of the logs. The router prints unexpected errors itself, past the
    // logger, so those are thrown to app.onError instead. Refusals (APIError) still become their usual response.
    logger: { log: logAuth },
    onAPIError: { throw: true },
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
          before: async (user, ctx) => {
            const name = user.name?.trim() || user.email.split("@")[0]!;
            // Only the sign-up form can be corrected and resubmitted. A name from Google (or a magic link) is cut to fit.
            if (ctx?.path === "/sign-up/email") rejectLongName(name);
            return { data: { ...user, name: fitName(name) } };
          },
          after: async (user) => {
            await createPersonalList(db, user.id);
          },
        },
        update: {
          before: async (changes) => rejectLongName(changes.name),
          after: async (user) => {
            // In the background: Better Auth deletes a banned user's sessions next, and nothing here may stop that.
            if (user?.banned) {
              waitUntil(closeUserSockets(env, db, user.id).catch((err) => logError("[ban] closing sockets failed", err)));
            }
          },
        },
        delete: {
          // Shared lists outlive their owner: each goes to the member who joined first (rowid breaks ties).
          // Lists with no other members are left to the cascade, which deletes them with their todos.
          before: async (user) => {
            await closeUserSockets(env, db, user.id);

            const { list, listMember } = schema;
            const ownedLists = sql`(SELECT ${list.id} FROM ${list} WHERE ${list.ownerId} = ${user.id})`;
            // Evaluated when the batch runs, so it sees members and transfers as they are at that moment.
            const heir = (listId: AnyColumn) =>
              sql`(SELECT m.user_id FROM list_member m WHERE m.list_id = ${listId} AND m.user_id <> ${user.id} ORDER BY m.created_at, m.rowid LIMIT 1)`;
            const [, , heirs] = await db.batch([
              // The departing owner's row goes first: the database allows one owner row per list.
              db
                .delete(listMember)
                .where(
                  and(
                    eq(listMember.userId, user.id),
                    sql`${listMember.listId} IN ${ownedLists}`,
                    sql`${heir(listMember.listId)} IS NOT NULL`,
                  ),
                ),
              db
                .update(listMember)
                .set({ role: "owner" })
                .where(
                  and(sql`${listMember.listId} IN ${ownedLists}`, sql`${listMember.userId} = ${heir(listMember.listId)}`),
                ),
              db
                .update(list)
                .set({ ownerId: sql`${heir(list.id)}` })
                .where(and(eq(list.ownerId, user.id), sql`${heir(list.id)} IS NOT NULL`))
                .returning({ listId: list.id }),
            ]);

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
