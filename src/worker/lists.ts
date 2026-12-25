import { zValidator } from "@hono/zod-validator";
import { and, count, desc, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import {
  addMemberSchema,
  createListSchema,
  createListWithTodosSchema,
  createTodoSchema,
  mergeListsSchema,
  moveTodoSchema,
  transferListSchema,
  updateListSchema,
  updateTodoSchema,
  type Collaborators,
  type List,
  type Member,
  type MergeResult,
  type Overview,
  type Todo,
} from "../shared/schemas";
import { planMerge } from "../shared/merge";
import { createPersonalList, type Db } from "./auth";
import { notifyRoom, requireList, requireSession, type Env } from "./middleware";
import { list, listMember, todos, user } from "./schema";

const creator = alias(user, "creator");
const completer = alias(user, "completer");
const myMembership = alias(listMember, "my_membership");

/** Todos with creator/completer names resolved. `where` is combined with the caller's scope. */
function selectTodos(db: Db, where: SQL | undefined) {
  return db
    .select({
      id: todos.id,
      listId: todos.listId,
      title: todos.title,
      completed: todos.completed,
      createdAt: todos.createdAt,
      completedAt: todos.completedAt,
      createdById: creator.id,
      createdByName: creator.name,
      completedById: completer.id,
      completedByName: completer.name,
      listName: list.name,
    })
    .from(todos)
    .innerJoin(list, eq(list.id, todos.listId))
    .leftJoin(creator, eq(creator.id, todos.createdBy))
    .leftJoin(completer, eq(completer.id, todos.completedBy))
    .where(where)
    .orderBy(desc(todos.createdAt));
}

type TodoRow = Awaited<ReturnType<typeof selectTodos>>[number];

const toTodo = (row: TodoRow): Todo & { listId: string } => ({
  id: row.id,
  listId: row.listId,
  title: row.title,
  completed: row.completed,
  createdAt: row.createdAt,
  createdBy: row.createdById ? { id: row.createdById, name: row.createdByName ?? "" } : null,
  completedBy: row.completedById ? { id: row.completedById, name: row.completedByName ?? "" } : null,
  completedAt: row.completedAt,
});

/** D1 allows at most 100 bound parameters per statement and a todo row binds 6, so bulk inserts are chunked. */
const TODO_ROWS_PER_INSERT = 16;
/** Ids per `IN (...)` delete, under the same 100-parameter limit. */
const IDS_PER_DELETE = 90;

const chunk = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/** A new list owned by `userId`: the statements that create it (plus the owner membership) and the `List` the API returns. */
function newList(db: Db, userId: string, name: string) {
  const now = Date.now();
  const id = crypto.randomUUID();
  const created: List = { id, name, ownerId: userId, role: "owner", memberCount: 1, createdAt: now, lastSeenAt: null };
  const statements = [
    db.insert(list).values({ id, name, ownerId: userId, createdAt: now }),
    db.insert(listMember).values({ listId: id, userId, role: "owner", createdAt: now }),
  ] as const;
  return { created, statements };
}

/** A new list owned by `userId` with its first todos: the statements that create it and the `List` the API returns. */
export function newListWithTodos(db: Db, userId: string, name: string, titles: readonly string[]) {
  const { created, statements } = newList(db, userId, name);
  const rows = titles.map(
    (title, i): typeof todos.$inferInsert => ({
      id: crypto.randomUUID(),
      listId: created.id,
      title,
      completed: false,
      // The list view sorts newest first, so stepping back 1 ms per title keeps the given order.
      createdAt: created.createdAt - i,
      createdBy: userId,
    }),
  );
  return {
    created,
    statements: [
      ...statements,
      ...chunk(rows, TODO_ROWS_PER_INSERT).map((part) => db.insert(todos).values(part)),
    ] as const,
  };
}

/** The 403 message when `userId` already owns as many lists as their quota allows, else null. Only owned lists count. */
async function listQuotaError(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({
      quota: user.listQuota,
      owned: sql<number>`(SELECT count(*) FROM ${list} WHERE ${list.ownerId} = ${userId})`,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row || row.owned < row.quota) return null;
  return `You've reached your limit of ${row.quota} ${row.quota === 1 ? "list" : "lists"}. Delete one or ask the admin for more.`;
}

/** Creates a list and fills it with todos in one atomic batch. */
export async function createListWithTodos(db: Db, userId: string, name: string, titles: readonly string[]) {
  const { created, statements } = newListWithTodos(db, userId, name, titles);
  await db.batch(statements);
  return created;
}

export const lists = new Hono<Env>()
  .use("*", requireSession)

  // ----- Lists -----------------------------------------------------------
  .get("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;

    const memberCounts = db
      .select({ listId: listMember.listId, memberCount: count().as("member_count") })
      .from(listMember)
      .groupBy(listMember.listId)
      .as("mc");

    const query = () =>
      db
        .select({
          id: list.id,
          name: list.name,
          ownerId: list.ownerId,
          createdAt: list.createdAt,
          role: listMember.role,
          lastSeenAt: listMember.lastSeenAt,
          memberCount: sql<number>`coalesce(${memberCounts.memberCount}, 0)`,
        })
        .from(listMember)
        .innerJoin(list, eq(list.id, listMember.listId))
        .leftJoin(memberCounts, eq(memberCounts.listId, list.id))
        .where(eq(listMember.userId, userId))
        .orderBy(list.createdAt);

    let rows = await query();
    if (rows.length === 0) {
      await createPersonalList(db, userId);
      rows = await query();
    }
    return c.json(rows satisfies List[]);
  })
  // All todos across every list the caller belongs to (for the aggregated dashboard).
  .get("/overview", async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;
    const myLists = db
      .select({ listId: listMember.listId })
      .from(listMember)
      .where(eq(listMember.userId, userId));
    const rows = await selectTodos(db, sql`${todos.listId} IN ${myLists}`);
    return c.json({ todos: rows.map((row) => ({ ...toTodo(row), listName: row.listName })) } satisfies Overview);
  })
  // Everyone the caller shares at least one list with (for share-panel suggestions).
  .get("/collaborators", async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;
    const rows = await db
      .selectDistinct({ id: user.id, name: user.name, email: user.email })
      .from(myMembership)
      .innerJoin(listMember, eq(listMember.listId, myMembership.listId))
      .innerJoin(user, eq(user.id, listMember.userId))
      .where(and(eq(myMembership.userId, userId), ne(listMember.userId, userId)))
      .orderBy(user.name);
    return c.json({ collaborators: rows } satisfies Collaborators);
  })
  // Creates a list and fills it with todos in one atomic batch.
  .post("/with-todos", zValidator("json", createListWithTodosSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;
    const { name, titles } = c.req.valid("json");
    const quotaError = await listQuotaError(db, userId);
    if (quotaError) return c.json({ error: quotaError }, 403);
    const created = await createListWithTodos(db, userId, name, titles);
    return c.json(created, 201);
  })
  .post("/", zValidator("json", createListSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;
    const { name } = c.req.valid("json");
    const quotaError = await listQuotaError(db, userId);
    if (quotaError) return c.json({ error: quotaError }, 403);
    const { created, statements } = newList(db, userId, name);
    await db.batch(statements);
    return c.json(created, 201);
  })
  .patch("/:listId", requireList("owner"), zValidator("json", updateListSchema), async (c) => {
    const { name } = c.req.valid("json");
    const listId = c.get("list").id;
    await c.get("db").update(list).set({ name }).where(eq(list.id, listId));
    notifyRoom(c.env, c.executionCtx, { type: "list", listId });
    return c.json({ ok: true });
  })
  .delete("/:listId", requireList("owner"), async (c) => {
    const listId = c.get("list").id;
    await c.get("db").delete(list).where(eq(list.id, listId));
    notifyRoom(c.env, c.executionCtx, { type: "list", listId });
    return c.body(null, 204);
  })
  // Moves every todo from other lists the caller owns into this one, drops duplicate titles, then deletes the sources.
  .post("/:listId/merge", requireList("owner"), zValidator("json", mergeListsSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;
    const targetId = c.get("list").id;
    const { sourceListIds } = c.req.valid("json");
    if (sourceListIds.includes(targetId)) return c.json({ error: "Can't merge a list into itself" }, 400);

    const owned = await db
      .select({ id: list.id })
      .from(list)
      .where(and(inArray(list.id, sourceListIds), eq(list.ownerId, userId)));
    if (owned.length !== sourceListIds.length) {
      return c.json({ error: "One of the selected lists no longer exists." }, 404);
    }

    const rows = await db
      .select({
        id: todos.id,
        listId: todos.listId,
        title: todos.title,
        completed: todos.completed,
        createdAt: todos.createdAt,
      })
      .from(todos)
      .where(inArray(todos.listId, [targetId, ...sourceListIds]));
    const plan = planMerge(targetId, rows);

    try {
      await db.batch([
        // One atomic batch, so the order only matters to the type: drizzle wants a fixed first statement.
        db.update(todos).set({ listId: targetId }).where(inArray(todos.listId, sourceListIds)),
        ...chunk(plan.removeIds, IDS_PER_DELETE).map((ids) => db.delete(todos).where(inArray(todos.id, ids))),
        db.delete(listMember).where(inArray(listMember.listId, sourceListIds)),
        db.delete(list).where(inArray(list.id, sourceListIds)),
      ]);
    } catch (err) {
      // A racing merge deleted a list we were moving todos into; the batch rolled back, so nothing changed.
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("FOREIGN KEY") || message.includes("SQLITE_CONSTRAINT")) {
        return c.json({ error: "A list changed while merging. Reload and try again." }, 409);
      }
      throw err;
    }

    for (const listId of sourceListIds) notifyRoom(c.env, c.executionCtx, { type: "list", listId });
    notifyRoom(c.env, c.executionCtx, { type: "todos", listId: targetId });

    const result: MergeResult = {
      movedCount: plan.moveCount,
      removedDuplicates: plan.removeIds.length,
      deletedLists: sourceListIds,
    };
    return c.json(result);
  })

  // Hands the list to an existing member. The caller stays on as an editor, so there is always exactly one owner.
  .post("/:listId/transfer", requireList("owner"), zValidator("json", transferListSchema), async (c) => {
    const db = c.get("db");
    const listId = c.get("list").id;
    const me = c.get("session").user.id;
    const { userId } = c.req.valid("json");
    if (userId === me) return c.json({ error: "You already own this list." }, 400);

    const [target] = await db
      .select({ userId: listMember.userId })
      .from(listMember)
      .where(and(eq(listMember.listId, listId), eq(listMember.userId, userId)))
      .limit(1);
    if (!target) return c.json({ error: "That person is not a member of this list." }, 404);

    // Each statement only fires if the previous one took effect, so a stale request (caller no longer
    // owner, target gone, or a concurrent transfer won) changes zero rows instead of leaving 0 or 2 owners.
    const results = await db.batch([
      db
        .update(listMember)
        .set({ role: "owner" })
        .where(
          and(
            eq(listMember.listId, listId),
            eq(listMember.userId, userId),
            sql`EXISTS (SELECT 1 FROM ${list} WHERE ${list.id} = ${listId} AND ${list.ownerId} = ${me})`,
          ),
        ),
      db
        .update(list)
        .set({ ownerId: userId })
        .where(
          and(
            eq(list.id, listId),
            eq(list.ownerId, me),
            sql`EXISTS (SELECT 1 FROM ${listMember} WHERE ${listMember.listId} = ${listId} AND ${listMember.userId} = ${userId} AND ${listMember.role} = 'owner')`,
          ),
        ),
      db
        .update(listMember)
        .set({ role: "editor" })
        .where(
          and(
            eq(listMember.listId, listId),
            eq(listMember.userId, me),
            sql`(SELECT ${list.ownerId} FROM ${list} WHERE ${list.id} = ${listId}) = ${userId}`,
          ),
        ),
    ]);
    // D1 reports rows changed per statement; the ownerId move is the one that must have happened.
    const moved = (results[1] as unknown as { meta: { changes: number } }).meta.changes;
    if (moved !== 1) {
      return c.json({ error: "The list changed while transferring. Reload and try again." }, 409);
    }

    notifyRoom(c.env, c.executionCtx, { type: "members", listId });
    notifyRoom(c.env, c.executionCtx, { type: "list", listId });
    return c.json({ ok: true });
  })

  // Marks the list as seen by the caller now (clears their "N new" badge). No broadcast: it only affects the caller.
  .post("/:listId/seen", requireList(), async (c) => {
    const lastSeenAt = Date.now();
    await c
      .get("db")
      .update(listMember)
      .set({ lastSeenAt })
      .where(and(eq(listMember.listId, c.get("list").id), eq(listMember.userId, c.get("session").user.id)));
    return c.json({ lastSeenAt });
  })

  // ----- Members ---------------------------------------------------------
  .get("/:listId/members", requireList(), async (c) => {
    const rows = await c
      .get("db")
      .select({ userId: user.id, name: user.name, email: user.email, role: listMember.role })
      .from(listMember)
      .innerJoin(user, eq(user.id, listMember.userId))
      .where(eq(listMember.listId, c.get("list").id))
      .orderBy(listMember.createdAt);
    return c.json(rows satisfies Member[]);
  })
  .post("/:listId/members", requireList("owner"), zValidator("json", addMemberSchema), async (c) => {
    const db = c.get("db");
    const listId = c.get("list").id;
    const { email } = c.req.valid("json");

    const [target] = await db
      .select({ id: user.id, name: user.name, email: user.email })
      .from(user)
      .where(eq(user.email, email.toLowerCase()))
      .limit(1);
    if (!target) return c.json({ error: "No account with that email" }, 404);

    const [existing] = await db
      .select({ userId: listMember.userId })
      .from(listMember)
      .where(and(eq(listMember.listId, listId), eq(listMember.userId, target.id)))
      .limit(1);
    if (existing) return c.json({ error: "Already a member" }, 409);

    await db
      .insert(listMember)
      .values({ listId, userId: target.id, role: "editor", createdAt: Date.now() });
    notifyRoom(c.env, c.executionCtx, { type: "members", listId });

    const member: Member = { userId: target.id, name: target.name, email: target.email, role: "editor" };
    return c.json(member, 201);
  })
  .delete("/:listId/members/:userId", requireList(), async (c) => {
    const listId = c.get("list").id;
    const targetId = c.req.param("userId");
    const me = c.get("session").user.id;

    // Owners can remove anyone except themselves; editors can only leave.
    const isSelf = targetId === me;
    if (c.get("role") !== "owner" && !isSelf) return c.json({ error: "Forbidden" }, 403);
    if (isSelf && c.get("role") === "owner") {
      return c.json({ error: "Owners can't leave their own list; delete it instead" }, 400);
    }

    const deleted = await c
      .get("db")
      .delete(listMember)
      .where(and(eq(listMember.listId, listId), eq(listMember.userId, targetId)))
      .returning({ userId: listMember.userId });
    if (deleted.length === 0) return c.json({ error: "Not found" }, 404);

    notifyRoom(c.env, c.executionCtx, { type: "members", listId });
    return c.body(null, 204);
  })

  // ----- Todos -----------------------------------------------------------
  .get("/:listId/todos", requireList(), async (c) => {
    const rows = await selectTodos(c.get("db"), eq(todos.listId, c.get("list").id));
    return c.json(rows.map(toTodo));
  })
  .post("/:listId/todos", requireList(), zValidator("json", createTodoSchema), async (c) => {
    const listId = c.get("list").id;
    const me = c.get("session").user;
    const { title } = c.req.valid("json");
    const row: typeof todos.$inferInsert = {
      id: crypto.randomUUID(),
      listId,
      title,
      completed: false,
      createdAt: Date.now(),
      createdBy: me.id,
    };
    await c.get("db").insert(todos).values(row);
    notifyRoom(c.env, c.executionCtx, { type: "todos", listId });
    const created: Todo = {
      id: row.id,
      title,
      completed: false,
      createdAt: row.createdAt,
      createdBy: { id: me.id, name: me.name },
      completedBy: null,
      completedAt: null,
    };
    return c.json(created, 201);
  })
  .patch("/:listId/todos/:todoId", requireList(), zValidator("json", updateTodoSchema), async (c) => {
    const db = c.get("db");
    const listId = c.get("list").id;
    const todoId = c.req.param("todoId");
    const me = c.get("session").user;
    const patch = c.req.valid("json");

    // Completing stamps who did it; un-completing clears the stamp.
    const attribution =
      patch.completed === undefined
        ? {}
        : patch.completed
          ? { completedBy: me.id, completedAt: Date.now() }
          : { completedBy: null, completedAt: null };

    const updated = await db
      .update(todos)
      .set({ ...patch, ...attribution })
      .where(and(eq(todos.id, todoId), eq(todos.listId, listId)))
      .returning({ id: todos.id });
    if (updated.length === 0) return c.json({ error: "Not found" }, 404);

    notifyRoom(c.env, c.executionCtx, { type: "todos", listId });
    const [row] = await selectTodos(db, eq(todos.id, todoId));
    return c.json(toTodo(row));
  })
  // Editors can move a todo between any two lists they belong to.
  .post("/:listId/todos/:todoId/move", requireList(), zValidator("json", moveTodoSchema), async (c) => {
    const db = c.get("db");
    const listId = c.get("list").id;
    const todoId = c.req.param("todoId");
    const userId = c.get("session").user.id;
    const { toListId } = c.req.valid("json");

    if (toListId !== listId) {
      const [target] = await db
        .select({ userId: listMember.userId })
        .from(listMember)
        .where(and(eq(listMember.listId, toListId), eq(listMember.userId, userId)))
        .limit(1);
      if (!target) return c.json({ error: "Not found" }, 404);

      const moved = await db
        .update(todos)
        .set({ listId: toListId })
        .where(and(eq(todos.id, todoId), eq(todos.listId, listId)))
        .returning({ id: todos.id });
      if (moved.length === 0) return c.json({ error: "Not found" }, 404);

      notifyRoom(c.env, c.executionCtx, { type: "todos", listId });
      notifyRoom(c.env, c.executionCtx, { type: "todos", listId: toListId });
    }

    const [row] = await selectTodos(db, and(eq(todos.id, todoId), eq(todos.listId, toListId)));
    if (!row) return c.json({ error: "Not found" }, 404);
    return c.json(toTodo(row));
  })
  .delete("/:listId/todos/:todoId", requireList(), async (c) => {
    const listId = c.get("list").id;
    const todoId = c.req.param("todoId");
    const deleted = await c
      .get("db")
      .delete(todos)
      .where(and(eq(todos.id, todoId), eq(todos.listId, listId)))
      .returning({ id: todos.id });
    if (deleted.length === 0) return c.json({ error: "Not found" }, 404);
    notifyRoom(c.env, c.executionCtx, { type: "todos", listId });
    return c.body(null, 204);
  })
  .delete("/:listId/todos", requireList(), async (c) => {
    const listId = c.get("list").id;
    await c
      .get("db")
      .delete(todos)
      .where(and(eq(todos.listId, listId), eq(todos.completed, true)));
    notifyRoom(c.env, c.executionCtx, { type: "todos", listId });
    return c.body(null, 204);
  })

  // ----- Realtime --------------------------------------------------------
  .get("/:listId/ws", requireList(), (c) => {
    const listId = c.get("list").id;
    const stub = c.env.LIST_ROOM.get(c.env.LIST_ROOM.idFromName(listId));
    return stub.fetch(c.req.raw);
  });
