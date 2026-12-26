import { QueryObserver, type QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { List, Overview, Todo } from "../../src/shared/schemas";
import { keys } from "../../src/client/queryKeys";
import { placeholderTodo, type TodoWrite } from "../../src/client/todoCache";
import {
  createQueryClient,
  hasUnsavedWrites,
  refreshTodosSoon,
  todosQuery,
  todoWriteOptions,
  writesSettled,
} from "../../src/client/todoSync";

const { server, api } = vi.hoisted(() => {
  /** Stands in for the API: a write lands when its turn in `gates` opens, so tests decide how long each one takes. */
  const server = {
    todos: {} as Record<string, Todo[]>,
    gates: [] as (() => void)[],
    log: [] as string[],
    failNext: false,
    fetchesFail: false,
    /** While set, fetches read the server at once but answer only when `releaseFetches` is called. */
    holdFetches: false,
    held: [] as (() => void)[],
  };
  const read = async <T>(name: string, get: () => T): Promise<T> => {
    server.log.push(`fetch ${name}`);
    if (server.fetchesFail) throw new Error("offline");
    const data = structuredClone(get());
    if (server.holdFetches) await new Promise<void>((release) => server.held.push(release));
    return data;
  };
  const write = async <T>(name: string, commit: () => T): Promise<T> => {
    server.log.push(name);
    await new Promise<void>((open) => server.gates.push(open));
    if (server.failNext) {
      server.failNext = false;
      throw new Error("nope");
    }
    return commit();
  };
  const api = {
    lists: {
      list: vi.fn(),
      overview: () =>
        read("overview", () => ({
          todos: Object.entries(server.todos).flatMap(([listId, todos]) =>
            todos.map((t) => ({ ...t, listId, listName: listId })),
          ),
        })),
    },
    todos: {
      list: (listId: string) => read(listId, () => server.todos[listId] ?? []),
      remove: (listId: string, id: string) =>
        write(`remove ${id}`, () => void (server.todos[listId] = server.todos[listId]!.filter((t) => t.id !== id))),
      clearCompleted: (listId: string) =>
        write("clear", () => void (server.todos[listId] = server.todos[listId]!.filter((t) => !t.completed))),
      move: (listId: string, id: string, toListId: string) =>
        write(`move ${id}`, () => {
          const moved = server.todos[listId]!.find((t) => t.id === id)!;
          server.todos[listId] = server.todos[listId]!.filter((t) => t.id !== id);
          server.todos[toListId] = [moved, ...server.todos[toListId]!];
          return moved;
        }),
      create: (listId: string, { title }: { title: string }) =>
        write(`create ${title}`, () => {
          const saved = { ...server.todos[listId]![0]!, id: `id-${title}`, title, completed: false };
          server.todos[listId] = [saved, ...server.todos[listId]!];
          return saved;
        }),
      update: (listId: string, id: string, patch: Partial<Todo>) =>
        write(`update ${JSON.stringify(patch)}`, () => {
          server.todos[listId] = server.todos[listId]!.map((t) => (t.id === id ? { ...t, ...patch } : t));
          return server.todos[listId]!.find((t) => t.id === id)!;
        }),
    },
  };
  return { server, api };
});
vi.mock("../../src/client/api", () => ({ api, UncertainError: class extends Error {} }));

const me = { id: "me", name: "Me" };
const row = (id: string): Todo => ({
  id,
  title: id,
  completed: false,
  createdAt: 1,
  createdBy: me,
  completedBy: null,
  completedAt: null,
});

let client: QueryClient;
const mutate = (write: TodoWrite) =>
  client
    .getMutationCache()
    .build(client, client.defaultMutationOptions(todoWriteOptions(client, me)))
    .execute(write);
const toggle = (completed: boolean) => mutate({ type: "update", listId: "A", id: "x", patch: { completed } });
const inList = () => client.getQueryData<Todo[]>(keys.todos("A"))!;
const inOverview = () => client.getQueryData<Overview>(keys.overview)!.todos;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
/** Lets the oldest write that reached the server finish. */
const land = async () => {
  server.gates.shift()!();
  await tick();
};
const fetches = () => server.log.filter((l) => l.startsWith("fetch")).length;
const releaseFetches = async () => {
  server.holdFetches = false;
  server.held.splice(0).forEach((release) => release());
  await tick();
};
/** Puts the overview on screen, loaded from the server. */
const showOverview = async () => {
  new QueryObserver<unknown>(client, { queryKey: keys.overview, queryFn: api.lists.overview, staleTime: 0 }).subscribe(
    () => {},
  );
  await tick();
  server.log = [];
};
const theyAdd = () => {
  server.todos.A = [...server.todos.A!, row("theirs")];
};
const alpha: List = { id: "A", name: "Alpha", ownerId: "me", role: "owner", memberCount: 2, createdAt: 0, lastSeenAt: null };

beforeEach(async () => {
  server.todos = { A: [row("x"), row("y")], B: [row("z")] };
  server.gates = [];
  server.failNext = false;
  server.fetchesFail = false;
  server.holdFetches = false;
  server.held = [];
  client = createQueryClient();
  client.setDefaultOptions({ queries: { staleTime: 30_000, retry: false } });
  client.setQueryData<List[]>(keys.lists, [alpha, { ...alpha, id: "B", name: "Beta" }]);
  client.setQueryData<Overview>(keys.overview, { todos: [] });
  await client.fetchQuery(todosQuery("A"));
  server.log = [];
});

describe("todo writes", () => {
  it("a list fetch also lands in the overview", () => {
    expect(inOverview().map((t) => [t.id, t.listName])).toEqual([
      ["x", "Alpha"],
      ["y", "Alpha"],
    ]);
  });

  it("confirms a new todo from the response alone, in both caches", async () => {
    const done = mutate({ type: "create", listId: "A", placeholder: placeholderTodo("milk", me) });
    await tick();
    expect(inList()[0]!.id).toMatch(/^optimistic-/);
    await land();
    await done;
    expect(inList().map((t) => t.id)).toEqual(["id-milk", "x", "y"]);
    expect(
      inOverview()
        .map((t) => t.id)
        .sort(),
    ).toEqual(["id-milk", "x", "y"]);
    expect(fetches()).toBe(0);
  });

  it("sends writes one at a time, in order, and never shows an older one", async () => {
    const all = Promise.all([toggle(true), toggle(false), toggle(true)]);
    await tick();
    expect(server.log).toEqual(['update {"completed":true}']);
    const shown = [inList()[0]!.completed];
    for (let i = 0; i < 3; i++) {
      await land();
      shown.push(inList()[0]!.completed);
    }
    await all;
    expect(shown).toEqual([true, true, true, true]);
    expect(server.log).toEqual(['update {"completed":true}', 'update {"completed":false}', 'update {"completed":true}']);
    expect(server.todos.A![0]!.completed).toBe(true);
  });

  it("holds events back while writing, then fetches once and brings in the other person's change", async () => {
    const all = Promise.all([toggle(true), toggle(false)]);
    await tick();
    await land();
    server.todos.A = [...server.todos.A!, row("theirs")];
    refreshTodosSoon(client, "A");
    await tick(80);
    expect(fetches()).toBe(0);
    expect(inList()[0]!.completed).toBe(false);
    await land();
    await all;
    await tick(80);
    expect(fetches()).toBe(1);
    expect(inList().map((t) => t.id)).toEqual(["x", "y", "theirs"]);
    expect(inOverview().map((t) => t.id)).toContain("theirs");
  });

  it("fetches again when a write interrupts a fetch", async () => {
    server.todos.A = [...server.todos.A!, row("theirs")];
    void client.fetchQuery({ ...todosQuery("A"), staleTime: 0 }).catch(() => {});
    const done = toggle(true);
    await tick();
    expect(inList().map((t) => t.id)).toEqual(["x", "y"]);
    await land();
    await done;
    await tick(80);
    expect(inList().map((t) => [t.id, t.completed])).toEqual([
      ["x", true],
      ["y", false],
      ["theirs", false],
    ]);
  });

  it("takes back only the write that failed", async () => {
    const failed = toggle(true).catch((e: Error) => e.message);
    const renamed = mutate({ type: "update", listId: "A", id: "y", patch: { title: "renamed" } });
    await tick();
    server.failNext = true;
    await land();
    expect(await failed).toBe("nope");
    expect(inList().map((t) => [t.title, t.completed])).toEqual([
      ["x", false],
      ["renamed", false],
    ]);
    expect(
      inOverview()
        .map((t) => t.title)
        .sort(),
    ).toEqual(["renamed", "x"]);
    await land();
    await renamed;
  });

  it("doesn't take back a failed write under a newer one to the same row", async () => {
    const failed = toggle(true).catch(() => {});
    const renamed = mutate({ type: "update", listId: "A", id: "x", patch: { title: "renamed" } });
    await tick();
    server.failNext = true;
    await land();
    await failed;
    expect(inList()[0]!.title).toBe("renamed");
    await land();
    await renamed;
    await tick(80);
    expect(inList()[0]).toMatchObject({ title: "renamed", completed: false });
  });

  it("fetches the list again after a failed write", async () => {
    const failed = toggle(true).catch(() => {});
    await tick();
    theyAdd();
    server.failNext = true;
    await land();
    await failed;
    await tick(80);
    expect(inList().map((t) => t.id)).toEqual(["x", "y", "theirs"]);
  });

  it("removes a todo from both caches, and puts it back if that fails", async () => {
    const remove = () => mutate({ type: "remove", listId: "A", id: "x" });
    const failed = remove().catch(() => {});
    await tick();
    expect([inList(), inOverview()].map((todos) => todos.map((t) => t.id))).toEqual([["y"], ["y"]]);
    server.failNext = true;
    await land();
    await failed;
    expect([inList(), inOverview()].map((todos) => todos.map((t) => t.id).sort())).toEqual([
      ["x", "y"],
      ["x", "y"],
    ]);
    await tick(80);
    const done = remove();
    await tick();
    await land();
    await done;
    expect([inList(), inOverview()].map((todos) => todos.map((t) => t.id))).toEqual([["y"], ["y"]]);
  });

  it("clears completed todos from both caches", async () => {
    server.todos.A = [{ ...row("x"), completed: true }, row("y")];
    await client.fetchQuery({ ...todosQuery("A"), staleTime: 0 });
    const done = mutate({ type: "clearCompleted", listId: "A" });
    await tick();
    expect([inList(), inOverview()].map((todos) => todos.map((t) => t.id))).toEqual([["y"], ["y"]]);
    await land();
    await done;
    expect(server.todos.A!.map((t) => t.id)).toEqual(["y"]);
  });

  it("moves a todo out of one list and into the other at once", async () => {
    await client.fetchQuery(todosQuery("B"));
    const done = mutate({ type: "move", listId: "A", todo: inList()[0]!, toListId: "B" });
    await tick();
    const inB = () => client.getQueryData<Todo[]>(keys.todos("B"))!.map((t) => t.id);
    expect(inList().map((t) => t.id)).toEqual(["y"]);
    expect(inB()).toEqual(["x", "z"]);
    expect(inOverview().find((t) => t.id === "x")?.listName).toBe("Beta");
    // Events for either list have to wait for the move.
    refreshTodosSoon(client, "B");
    server.log = [];
    await tick(80);
    expect(fetches()).toBe(0);
    await land();
    await done;
    await tick(80);
    expect(server.log).toEqual(["fetch B"]);
    expect(inB()).toEqual(["x", "z"]);
  });
});

describe("fetches that overlap a change", () => {
  it("replaces a list fetch that started during a write", async () => {
    const done = toggle(true);
    await tick();
    server.holdFetches = true;
    void client.fetchQuery({ ...todosQuery("A"), staleTime: 0 }).catch(() => {});
    await tick();
    await land();
    await done;
    await tick(80);
    await releaseFetches();
    expect(inList()[0]!.completed).toBe(true);
    expect(fetches()).toBe(2);
  });

  it("fetches again after a fetch that finished while a write was waiting", async () => {
    const done = toggle(true);
    await tick();
    await client.fetchQuery({ ...todosQuery("A"), staleTime: 0 });
    theyAdd();
    await land();
    await done;
    await tick(80);
    expect(inList().map((t) => [t.id, t.completed])).toEqual([
      ["x", true],
      ["y", false],
      ["theirs", false],
    ]);
  });

  it("starts an overview over when a list in it changes while it loads", async () => {
    server.holdFetches = true;
    await showOverview();
    theyAdd();
    refreshTodosSoon(client, "A");
    await tick(80);
    await releaseFetches();
    expect(inOverview().map((t) => t.id)).toContain("theirs");
    expect(server.log).toContain("fetch overview");
  });

  it("loads an overview that a write interrupted once the writes are done", async () => {
    await showOverview();
    server.holdFetches = true;
    void client.refetchQueries({ queryKey: keys.overview });
    const all = Promise.all([toggle(true), toggle(false)]);
    await tick();
    await releaseFetches();
    server.log = [];
    await land();
    expect(server.log).not.toContain("fetch overview");
    await land();
    await all;
    await tick();
    expect(server.log).toContain("fetch overview");
  });

  it("falls back to the overview when a list can't be fetched", async () => {
    await showOverview();
    server.fetchesFail = true;
    refreshTodosSoon(client, "A");
    await tick(80);
    expect(server.log).toEqual(["fetch A", "fetch overview"]);
  });
});

it("waits for the writes to the given lists only", async () => {
  const done = toggle(true);
  await tick();
  expect([hasUnsavedWrites(client, ["A", "B"]), hasUnsavedWrites(client, ["B"])]).toEqual([true, false]);
  await writesSettled(client, ["B"]);
  let settled = false;
  const waiting = writesSettled(client, ["A", "B"]).then(() => (settled = true));
  await tick(20);
  expect(settled).toBe(false);
  await land();
  await done;
  await waiting;
});
