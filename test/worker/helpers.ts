import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { generateSignedCookie } from "hono/cookie";
import type { Bindings } from "../../src/worker/auth";
import worker from "../../src/worker/index";

export const DAY = 24 * 60 * 60 * 1000;

export const bindings = env as unknown as Bindings;
export const db = env.DB;

export type TestUser = { id: string; email: string; cookie: string };

/** Inserts a user with a live session and returns the signed cookie Better Auth would have set. */
export async function createUser({ role = null, quota = 5 }: { role?: string | null; quota?: number } = {}): Promise<TestUser> {
  const id = crypto.randomUUID();
  const token = crypto.randomUUID();
  const email = `${id}@example.test`;
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        "INSERT INTO user (id, name, email, email_verified, role, list_quota, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?)",
      )
      .bind(id, id.slice(0, 8), email, role, quota, now, now),
    db
      .prepare("INSERT INTO session (id, user_id, token, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), id, token, now + DAY, now, now),
  ]);
  const signed = await generateSignedCookie("better-auth.session_token", token, bindings.BETTER_AUTH_SECRET);
  return { id, email, cookie: signed.split(";")[0]! };
}

type SendOptions = {
  body?: unknown;
  rawBody?: string;
  db?: D1Database;
  rooms?: Bindings["LIST_ROOM"];
  /** Other bindings to override. Better Auth is built once per database object, so pass `db: ownDb()` with these. */
  env?: Partial<Bindings>;
  headers?: Record<string, string>;
};

/** The same database behind a new object. */
export const ownDb = () => raceBefore(/^$/, async () => undefined);

/** Sends a request through the real Worker entry point as `user` (null = signed out). */
export async function request(user: TestUser | null, method: string, path: string, options: SendOptions = {}) {
  const ctx = createExecutionContext();
  const body = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  const req = new Request(`http://localhost:5173/api${path}`, {
    method,
    headers: {
      Origin: "http://localhost:5173",
      ...(user ? { Cookie: user.cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...options.headers,
    },
    body,
  }) as Parameters<typeof worker.fetch>[0];
  const res = await worker.fetch(
    req,
    { ...bindings, ...options.env, DB: options.db ?? db, LIST_ROOM: options.rooms ?? bindings.LIST_ROOM },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return res;
}

/** `request`, with the response reduced to its status and parsed body. */
export async function send(...args: Parameters<typeof request>) {
  const res = await request(...args);
  return { status: res.status, body: parse(await res.text()) };
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are asserted on, not typed.
function parse(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * The real D1, except `before` runs right before the first statement matching `pattern` executes, alone or in a
 * batch: the moment a racing request would land. If `before` throws, that statement fails instead.
 */
export function raceBefore(pattern: RegExp, before: () => Promise<unknown>): D1Database {
  const originals = new WeakMap<object, D1PreparedStatement>();
  let pending: (() => Promise<unknown>) | null = before;
  const land = async () => {
    const run = pending;
    pending = null;
    await run?.();
  };
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
    const wrapped = {
      bind: (...values: unknown[]) => wrap(statement.bind(...values)),
      run: () => land().then(() => statement.run()),
      all: () => land().then(() => statement.all()),
      raw: () => land().then(() => statement.raw()),
    } as unknown as D1PreparedStatement;
    originals.set(wrapped, statement);
    return wrapped;
  };
  return {
    prepare: (query: string) => (pattern.test(query) ? wrap(db.prepare(query)) : db.prepare(query)),
    batch: async (statements: D1PreparedStatement[]) => {
      if (statements.some((s) => originals.has(s))) await land();
      return db.batch(statements.map((s) => originals.get(s) ?? s));
    },
  } as D1Database;
}

/** The end state of a transfer, written directly: for races where the old owner's request is already past its checks. */
export function transferTo(listId: string, from: TestUser, to: TestUser) {
  return db.batch([
    db.prepare("UPDATE list_member SET role = 'editor' WHERE list_id = ? AND user_id = ?").bind(listId, from.id),
    db.prepare("UPDATE list SET owner_id = ? WHERE id = ?").bind(to.id, listId),
    db.prepare("UPDATE list_member SET role = 'owner' WHERE list_id = ? AND user_id = ?").bind(listId, to.id),
  ]);
}

/** A list owned by `owner` with `editors` added in the given order. */
export async function createList(owner: TestUser, editors: readonly TestUser[] = []): Promise<string> {
  const id = crypto.randomUUID();
  const now = Date.now();
  const addMember = db.prepare("INSERT INTO list_member (list_id, user_id, role, created_at) VALUES (?, ?, ?, ?)");
  await db.batch([
    db.prepare("INSERT INTO list (id, name, owner_id, created_at) VALUES (?, 'Test list', ?, ?)").bind(id, owner.id, now),
    addMember.bind(id, owner.id, "owner", now),
    ...editors.map((editor, i) => addMember.bind(id, editor.id, "editor", now + i + 1)),
  ]);
  return id;
}

export async function createTodo(listId: string, title = "Buy milk"): Promise<string> {
  const id = crypto.randomUUID();
  await db
    .prepare("INSERT INTO todos (id, list_id, title, completed, created_at) VALUES (?, ?, ?, 0, ?)")
    .bind(id, listId, title, Date.now())
    .run();
  return id;
}

/** Who owns the list, from both places ownership is stored. */
export async function ownership(listId: string) {
  const listRow = await db.prepare("SELECT owner_id FROM list WHERE id = ?").bind(listId).first<{ owner_id: string }>();
  const members = await db
    .prepare("SELECT user_id FROM list_member WHERE list_id = ? AND role = 'owner'")
    .bind(listId)
    .all<{ user_id: string }>();
  return { ownerId: listRow?.owner_id ?? null, ownerRows: members.results.map((m) => m.user_id) };
}

export async function count(sql: string, ...params: unknown[]): Promise<number> {
  return (
    (await db
      .prepare(`SELECT count(*) AS n FROM ${sql}`)
      .bind(...params)
      .first<number>("n")) ?? 0
  );
}
