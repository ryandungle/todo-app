import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { List, Todo } from "../../src/shared/schemas";
import { api, UncertainError } from "../../src/client/api";
import { keys } from "../../src/client/queryKeys";
import { placeholderTodo, type TodoWrite } from "../../src/client/todoCache";
import { createQueryClient, todosQuery, todoWriteOptions } from "../../src/client/todoSync";

// The real API client and sync code over a fake network. `AbortSignal.timeout` is shortened to TIMEOUT.
vi.mock("../../src/client/auth-client", () => ({ authClient: { $store: { notify: vi.fn() } } }));

const TIMEOUT = 40;
const me = { id: "me", name: "Me" };
const row = (id: string, over: Partial<Todo> = {}): Todo => ({
  id,
  title: id,
  completed: false,
  createdAt: 1,
  createdBy: me,
  completedBy: null,
  completedAt: null,
  ...over,
});

let todos: Todo[];
let log: string[];
/** What happens to the next write: nothing, or it reaches the server; either way no answer comes back. */
let hang: "lost" | "landed" | null;

const network = async (url: string, init: RequestInit): Promise<Response> => {
  const id = url.split("/todos/")[1];
  const body = init.body ? JSON.parse(String(init.body)) : null;
  const name = `${init.method} ${id ?? body?.title ?? ""}`.trim();
  log.push(name);
  if (init.method === "GET") return Response.json(todos);
  const commit = (): Todo => {
    if (init.method === "POST") todos = [row(`id-${body.title}`, { title: body.title }), ...todos];
    else todos = todos.map((t) => (t.id === id ? { ...t, ...body } : t));
    return todos.find((t) => t.id === (id ?? `id-${body.title}`))!;
  };
  if (!hang) return Response.json(commit());
  if (hang === "landed") commit();
  hang = null;
  return new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)));
};

const client = createQueryClient();
const mutate = (write: TodoWrite) =>
  client
    .getMutationCache()
    .build(client, client.defaultMutationOptions(todoWriteOptions(client, me)))
    .execute(write);
const tick = (id: string) => mutate({ type: "update", listId: "A", id, patch: { completed: true } });
const add = (title: string) => mutate({ type: "create", listId: "A", placeholder: placeholderTodo(title, me) });
const shown = () => client.getQueryData<Todo[]>(keys.todos("A"))!.map((t) => `${t.id}${t.completed ? " done" : ""}`);
const settle = () => new Promise((r) => setTimeout(r, 90));

beforeEach(async () => {
  todos = [row("x"), row("y")];
  log = [];
  hang = null;
  vi.stubGlobal("fetch", network);
  vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("signal timed out", "TimeoutError")), TIMEOUT);
    return controller.signal;
  });
  client.clear();
  client.setQueryData<List[]>(keys.lists, [
    { id: "A", name: "A", ownerId: "me", role: "owner", memberCount: 1, createdAt: 0, lastSeenAt: null },
  ]);
  await client.fetchQuery(todosQuery("A"));
  log = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([
  ["lost", ["x", "y done"]],
  ["landed", ["x done", "y done"]],
] as const)("a hung write (%s) times out, lets the next one through and ends up as on the server", async (kind, end) => {
  hang = kind;
  const first = tick("x").catch((e: Error) => e);
  const second = tick("y");
  const error = await first;
  expect(error).toBeInstanceOf(UncertainError);
  expect((error as Error).message).toBe("The server took too long to answer, so this may not have been saved.");
  await second;
  await settle();
  expect(log).toEqual(["PATCH x", "PATCH y", "GET"]);
  expect(shown()).toEqual(end);
});

it("a hung add that landed counts as saved, once", async () => {
  hang = "landed";
  await expect(add("milk")).resolves.toMatchObject({ id: "id-milk" });
  await settle();
  expect(shown()).toEqual(["id-milk", "x", "y"]);
  expect(log.filter((l) => l.startsWith("POST"))).toHaveLength(1);
});

it("a hung add that didn't land fails and takes its row away", async () => {
  hang = "lost";
  await expect(add("milk")).rejects.toBeInstanceOf(UncertainError);
  await settle();
  expect(shown()).toEqual(["x", "y"]);
});

it("times out while the body is still arriving, and leaves a caller's own abort alone", async () => {
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = new ReadableStream({
      start: (c) => init.signal!.addEventListener("abort", () => c.error(init.signal!.reason)),
    });
    return new Response(body);
  });
  await expect(api.todos.list("A")).rejects.toThrow("The server took too long to answer.");
  const mine = new AbortController();
  const listing = api.todos.list("A", mine.signal);
  mine.abort(new Error("changed my mind"));
  await expect(listing).rejects.toThrow("changed my mind");
});
