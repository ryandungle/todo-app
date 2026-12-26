import { count, desc, eq, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import { setQuotaSchema, type AdminUser } from "../shared/schemas";
import { requireAdmin, type Env } from "./middleware";
import { account, list, listMember, passkey, session, user } from "./schema";
import { validateJson } from "./validate";

// Ban, unban, role changes and deletion go through the Better Auth admin plugin (/api/auth/admin/*).
// Deleting a user first hands each shared list they own to its earliest member (user.delete.before hook
// in auth.ts), then cascades in the database to their remaining owned lists, those lists' todos and
// members, their own memberships, sessions, accounts and passkeys.
export const admin = new Hono<Env>()
  .use("*", requireAdmin)

  // Every user with list counts, last activity and how they can sign in. One query, newest first.
  .get("/users", async (c) => {
    const db = c.get("db");

    const owned = db
      .select({ userId: list.ownerId, n: count().as("owned_n") })
      .from(list)
      .groupBy(list.ownerId)
      .as("owned");
    const member = db
      .select({ userId: listMember.userId, n: count().as("member_n") })
      .from(listMember)
      .where(ne(listMember.role, "owner"))
      .groupBy(listMember.userId)
      .as("member");
    const seen = db
      .select({ userId: session.userId, at: sql<number>`max(${session.updatedAt})`.as("seen_at") })
      .from(session)
      .groupBy(session.userId)
      .as("seen");
    // List visits survive sign-out and bans (which delete sessions), so Last seen doesn't fall back to Never.
    const visited = db
      .select({ userId: listMember.userId, at: sql<number | null>`max(${listMember.lastSeenAt})`.as("visited_at") })
      .from(listMember)
      .groupBy(listMember.userId)
      .as("visited");
    const methods = db
      .select({
        userId: account.userId,
        google: sql<number>`max(${account.providerId} = 'google')`.as("has_google"),
        password: sql<number>`max(${account.providerId} = 'credential')`.as("has_password"),
      })
      .from(account)
      .groupBy(account.userId)
      .as("methods");
    const keys = db
      .select({ userId: passkey.userId, n: count().as("passkey_n") })
      .from(passkey)
      .groupBy(passkey.userId)
      .as("keys");

    const rows = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        role: user.role,
        banned: user.banned,
        banReason: user.banReason,
        // Raw ms integers, not Dates.
        banExpires: sql<number | null>`${user.banExpires}`,
        createdAt: sql<number>`${user.createdAt}`,
        listQuota: user.listQuota,
        ownedLists: sql<number>`coalesce(${owned.n}, 0)`,
        memberLists: sql<number>`coalesce(${member.n}, 0)`,
        // SQLite's two-argument max() is null if either side is, hence the coalesces.
        lastSeenAt: sql<number | null>`max(coalesce(${seen.at}, ${visited.at}), coalesce(${visited.at}, ${seen.at}))`,
        google: sql<number>`coalesce(${methods.google}, 0)`,
        password: sql<number>`coalesce(${methods.password}, 0)`,
        passkeys: sql<number>`coalesce(${keys.n}, 0)`,
      })
      .from(user)
      .leftJoin(owned, eq(owned.userId, user.id))
      .leftJoin(member, eq(member.userId, user.id))
      .leftJoin(seen, eq(seen.userId, user.id))
      .leftJoin(visited, eq(visited.userId, user.id))
      .leftJoin(methods, eq(methods.userId, user.id))
      .leftJoin(keys, eq(keys.userId, user.id))
      .orderBy(desc(user.createdAt));

    const users = rows.map(
      ({ google, password, passkeys, ...row }): AdminUser => ({
        ...row,
        banned: row.banned ?? false,
        lastSeenAt: row.lastSeenAt ?? null,
        // No Google, password or passkey means the only way they could have got in is a magic link.
        signInMethods: {
          google: google === 1,
          password: password === 1,
          passkeys,
          magicLink: google !== 1 && password !== 1 && passkeys === 0,
        },
      }),
    );
    return c.json(users);
  })

  .patch("/users/:userId/quota", validateJson(setQuotaSchema), async (c) => {
    const { listQuota } = c.req.valid("json");
    const updated = await c
      .get("db")
      .update(user)
      .set({ listQuota })
      .where(eq(user.id, c.req.param("userId")))
      .returning({ id: user.id });
    if (updated.length === 0) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });
