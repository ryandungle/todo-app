import { QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { List, Overview, OverviewTodo, Todo, UpdateTodoInput } from "../../src/shared/schemas";
import { keys } from "../../src/client/queryKeys";
import { isPendingTodo, placeholderTodo, uniqueTodos, type TodoWrite } from "../../src/client/todoCache";
import { createQueryClient, refreshTodosSoon, todosQuery, todoWriteOptions } from "../../src/client/todoSync";

// Two people change three lists at random over a slow, unreliable network. Once everything has settled, both caches
// must match the server. Seeds and timers are fixed, so a failing seed fails every time.
const { api } = vi.hoisted(() => ({ api: { lists: {}, todos: {} } as Record<string, Record<string, unknown>> }));
vi.mock("../../src/client/api", () => ({ api, UncertainError: class extends Error {} }));

const SEEDS = 120;
const STEPS = 25;
const LISTS = ["A", "B", "C"];
const me = { id: "me", name: "Me" };
const them = { id: "them", name: "Them" };

/** mulberry32 */
const randomFrom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const summary = (todos: Todo[]) => todos.map((t) => `${t.id} ${t.title} ${t.completed}`).sort();

type Conditions = { writeFailRate?: number; fetchFailRate?: number; ownEvents?: boolean };

async function run(seed: number, { writeFailRate = 0, fetchFailRate = 0, ownEvents = true }: Conditions) {
  const random = randomFrom(seed);
  const below = (n: number) => Math.floor(random() * n);
  const oneOf = <T>(items: T[]) => items[below(items.length)];
  let count = 0;
  let unreliable = false;
  const make = (title: string, createdBy = me): Todo => {
    count += 1;
    return { id: `t${count}`, title, completed: false, createdAt: count, createdBy, completedBy: null, completedAt: null };
  };
  const db: Record<string, Todo[]> = Object.fromEntries(LISTS.map((l) => [l, [make("a"), make("b", them), make("c")]]));
  const client = createQueryClient();
  const announce = (listId: string) => setTimeout(() => refreshTodosSoon(client, listId), below(120));

  const latency = () => wait(5 + below(random() < 0.2 ? 600 : 120));
  const read = async <T>(get: () => T): Promise<T> => {
    await latency();
    if (unreliable && random() < fetchFailRate) throw new Error("network");
    const data = structuredClone(get());
    await latency();
    return data;
  };
  /** May fail before it reaches the server, or after: then only the answer is lost. */
  const write = async <T>(lists: string[], commit: () => T): Promise<T> => {
    await latency();
    const fails = random() < writeFailRate;
    if (fails && random() < 0.5) throw new Error("network");
    const result = structuredClone(commit());
    if (ownEvents) lists.forEach(announce);
    await latency();
    if (fails) throw new Error("network");
    return result;
  };
  const take = (listId: string, id: string): Todo => {
    const found = db[listId]!.find((t) => t.id === id);
    if (!found) throw new Error("Not found");
    db[listId] = db[listId]!.filter((t) => t !== found);
    return found;
  };
  const change = (listId: string, id: string, patch: UpdateTodoInput): Todo => {
    const changed = { ...take(listId, id), ...patch };
    db[listId]!.push(changed);
    return changed;
  };
  const move = (from: string, id: string, to: string): Todo => {
    const moved = take(from, id);
    db[to]!.push(moved);
    return moved;
  };
  const create = (listId: string, title: string, by = me): Todo => {
    const created = make(title, by);
    db[listId]!.push(created);
    return created;
  };

  api.lists = {
    list: () =>
      read(() =>
        LISTS.map(
          (id): List => ({ id, name: id, ownerId: "me", role: "owner", memberCount: 2, createdAt: 0, lastSeenAt: null }),
        ),
      ),
    overview: () =>
      read((): Overview => ({ todos: LISTS.flatMap((l) => db[l]!.map((t) => ({ ...t, listId: l, listName: l }))) })),
  };
  api.todos = {
    list: (l: string) => read(() => db[l]!),
    create: (l: string, { title }: { title: string }) => write([l], () => create(l, title)),
    update: (l: string, id: string, patch: UpdateTodoInput) => write([l], () => change(l, id, patch)),
    remove: (l: string, id: string) => write([l], () => void take(l, id)),
    clearCompleted: (l: string) => write([l], () => void (db[l] = db[l]!.filter((t) => !t.completed))),
    move: (l: string, id: string, to: string) => write([l, to], () => move(l, id, to)),
  };

  const stops = [
    new QueryObserver<unknown>(client, { queryKey: keys.lists, queryFn: api.lists.list as () => Promise<unknown> }),
    new QueryObserver<unknown>(client, { queryKey: keys.overview, queryFn: api.lists.overview as () => Promise<unknown> }),
    new QueryObserver<unknown>(client, todosQuery("A")),
  ].map((observer) => observer.subscribe(() => {}));
  await vi.advanceTimersByTimeAsync(3_000);
  unreliable = true;

  const options = client.defaultMutationOptions(todoWriteOptions(client, me));
  const mutate = (w: TodoWrite) =>
    void client
      .getMutationCache()
      .build(client, options)
      .execute(w)
      .catch(() => {});
  const onScreen = (): OverviewTodo[] => uniqueTodos(client.getQueryData<Overview>(keys.overview)!).todos;

  const iAct = () => {
    const listId = oneOf(LISTS)!;
    const target = oneOf(onScreen().filter((t) => !isPendingTodo(t)));
    const kind = random();
    if (kind < 0.2 || !target) mutate({ type: "create", listId, placeholder: placeholderTodo(`n${count}`, me) });
    else if (kind < 0.55)
      mutate({ type: "update", listId: target.listId, id: target.id, patch: { completed: !target.completed } });
    else if (kind < 0.65) mutate({ type: "update", listId: target.listId, id: target.id, patch: { title: `r${below(99)}` } });
    else if (kind < 0.77) mutate({ type: "remove", listId: target.listId, id: target.id });
    else if (kind < 0.92 && listId !== target.listId)
      mutate({ type: "move", listId: target.listId, todo: target, toListId: listId });
    else mutate({ type: "clearCompleted", listId });
  };
  const theyAct = () => {
    const listId = oneOf(LISTS)!;
    const target = oneOf(db[listId]!);
    const kind = random();
    if (kind < 0.4 || !target) create(listId, `o${count}`, them);
    else if (kind < 0.7) change(listId, target.id, { completed: !target.completed });
    else if (kind < 0.85) take(listId, target.id);
    else {
      const to = oneOf(LISTS)!;
      move(listId, target.id, to);
      announce(to);
    }
    announce(listId);
  };
  /** Refetches nobody announced: a view opening, the window getting focus. */
  const somethingRefetches = () => {
    if (random() < 0.5) void client.fetchQuery({ ...todosQuery(oneOf(LISTS)!), staleTime: 0 }).catch(() => {});
    else void client.refetchQueries({ queryKey: random() < 0.6 ? keys.overview : keys.lists, exact: true });
  };

  for (let i = 0; i < STEPS; i++) {
    const kind = random();
    if (kind < 0.65) iAct();
    else if (kind < 0.9) theyAct();
    else somethingRefetches();
    await vi.advanceTimersByTimeAsync(below(random() < 0.3 ? 400 : 60));
  }
  await vi.advanceTimersByTimeAsync(30_000);
  if (fetchFailRate > 0) {
    // With failed fetches the caches may be behind until the next event, so give every list one.
    unreliable = false;
    LISTS.forEach(announce);
    await vi.advanceTimersByTimeAsync(5_000);
  }

  for (const l of LISTS) {
    const expected = summary(db[l]!);
    expect(summary(onScreen().filter((t) => t.listId === l)), `overview, list ${l}, seed ${seed}`).toEqual(expected);
    const cached = client.getQueryData<Todo[]>(keys.todos(l));
    if (cached) expect(summary(cached), `todos, list ${l}, seed ${seed}`).toEqual(expected);
  }
  expect(client.isMutating(), `seed ${seed}`).toBe(0);
  stops.forEach((stop) => stop());
  client.clear();
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it.each<[string, Conditions]>([
  ["a reliable network", {}],
  ["failing writes", { writeFailRate: 0.25 }],
  ["failing writes and fetches", { writeFailRate: 0.15, fetchFailRate: 0.1 }],
  // Then only the answers, the rollback and the refetch after a failure keep the caches right.
  ["failing writes and no events for them", { writeFailRate: 0.2, ownEvents: false }],
])("both caches match the server in the end, with %s", async (_name, conditions) => {
  for (let seed = 1; seed <= SEEDS; seed++) await run(seed, conditions);
});
