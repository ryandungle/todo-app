import {
  CancelledError,
  QueryCache,
  QueryClient,
  useIsMutating,
  type UseMutationOptions,
} from "@tanstack/react-query";
import type { Actor, List, Overview, Todo } from "../shared/schemas";
import { api, UncertainError } from "./api";
import { keys } from "./queryKeys";
import {
  applyWrite,
  confirmWrite,
  findLanded,
  listsOf,
  overviewForLists,
  overviewWithList,
  rowOf,
  todosIn,
  undoWrite,
  type TodoWrite,
} from "./todoCache";

// Keeps each list's todos and the overview in step with each other, with my own writes and with room events.

const REFRESH_DELAY = 50;
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Runs `task` after a short delay; calls with the same id in the meantime collapse into one. */
export function soon(id: string, task: () => void) {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      task();
    }, REFRESH_DELAY),
  );
}

export const todosQuery = (listId: string) => ({
  queryKey: keys.todos(listId),
  queryFn: () => api.todos.list(listId),
});

/** Changes cached data without making it look freshly fetched, so the stale time still counts from the last fetch. */
function patch<T>(queryClient: QueryClient, queryKey: readonly unknown[], change: (data: T) => T) {
  const state = queryClient.getQueryState<T>(queryKey);
  if (state?.data === undefined) return;
  queryClient.setQueryData<T>(queryKey, change(state.data), { updatedAt: state.dataUpdatedAt });
}

function patchOverviewList(queryClient: QueryClient, listId: string, change: (todos: Todo[]) => Todo[]) {
  const list = queryClient.getQueryData<List[]>(keys.lists)?.find((l) => l.id === listId);
  if (!list) return;
  patch<Overview>(queryClient, keys.overview, (overview) =>
    overviewWithList(overview, list, change(todosIn(overview, listId))),
  );
}

/** The app's query client. Every fetch of the lists or of one list's todos also updates the overview. */
export function createQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
    queryCache: new QueryCache({
      onSuccess: (data, { queryKey }) => {
        const [root, listId, part] = queryKey;
        // Read before my waiting writes got there, so it has to be fetched again after them.
        if (root === "overview" && writesInFlight(queryClient) > 0) behind.add(OVERVIEW);
        if (part === "todos" && writesTo(queryClient, String(listId)) > 0) behind.add(String(listId));
        if (root !== "lists") return;
        if (listId === undefined) {
          patch<Overview>(queryClient, keys.overview, (overview) => overviewForLists(overview, data as List[]));
        } else if (part === "todos") {
          patchOverviewList(queryClient, String(listId), () => data as Todo[]);
        }
      },
    }),
  });
  return queryClient;
}

const isFetching = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
  queryClient.getQueryState(queryKey)?.fetchStatus === "fetching";

/** Fetches again from scratch. Cancels first, because a first load still under way would otherwise be reused. */
export async function reload(queryClient: QueryClient, queryKey: readonly unknown[]) {
  await queryClient.cancelQueries({ queryKey, exact: true });
  await queryClient.refetchQueries({ queryKey, exact: true });
}

// ---------------------------------------------------------------------------
// Refetching after room events
// ---------------------------------------------------------------------------

/** What has to be fetched again once my writes to it have settled: list ids, and OVERVIEW. */
const behind = new Set<string>();
const OVERVIEW = "overview";

const TODO_WRITES = ["todo-write"] as const;

/** How many of my todo writes are queued or on their way, optionally only those matching `where`. */
const writesInFlight = (queryClient: QueryClient, where: (write: TodoWrite) => boolean = () => true) =>
  queryClient.isMutating({
    mutationKey: TODO_WRITES,
    predicate: (m) => where(m.state.variables as TodoWrite),
  });

const writesTo = (queryClient: QueryClient, listId: string) =>
  writesInFlight(queryClient, (write) => listsOf(write).includes(listId));

/** How many of my todo writes haven't been answered yet. */
export const useUnsavedWrites = () => useIsMutating({ mutationKey: TODO_WRITES });

export const hasUnsavedWrites = (queryClient: QueryClient, listIds: string[]) =>
  listIds.some((id) => writesTo(queryClient, id) > 0);

/** Resolves once none of my writes to these lists are waiting or on their way, whether they worked or not. */
export const writesSettled = (queryClient: QueryClient, listIds: string[]) =>
  new Promise<void>((resolve) => {
    const check = () => {
      if (hasUnsavedWrites(queryClient, listIds)) return;
      unsubscribe();
      resolve();
    };
    const unsubscribe = queryClient.getMutationCache().subscribe(check);
    check();
  });

/** Fetches one list's todos, or remembers to do it later: during my own writes the answer could undo them on screen. */
async function refreshTodos(queryClient: QueryClient, listId: string) {
  if (writesTo(queryClient, listId) > 0) {
    behind.add(listId);
    return;
  }
  behind.delete(listId);
  // An overview still loading may have read this list before it changed.
  if (isFetching(queryClient, keys.overview)) void reload(queryClient, keys.overview);
  // Same for a fetch of the list itself: start over instead of joining it.
  await queryClient.cancelQueries({ queryKey: keys.todos(listId) });
  try {
    await queryClient.fetchQuery({ ...todosQuery(listId), staleTime: 0 });
  } catch (err) {
    // Cancelled means something newer took over. After a real failure, fall back to the full overview.
    if (!(err instanceof CancelledError)) void reload(queryClient, keys.overview);
  }
}

export const refreshTodosSoon = (queryClient: QueryClient, listId: string) =>
  soon(`todos:${listId}`, () => void refreshTodos(queryClient, listId));

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/** Everything behind an unanswered add waits for this check, so it gets less time than a normal request. */
const LANDED_CHECK_TIMEOUT = 5_000;

/** Adding twice makes two tasks, so an add without an answer is looked up before it counts as failed. */
async function create(queryClient: QueryClient, listId: string, placeholder: Todo): Promise<Todo> {
  const known = cachedTodos(queryClient, listId);
  try {
    return await api.todos.create(listId, { title: placeholder.title });
  } catch (err) {
    if (!(err instanceof UncertainError)) throw err;
    const onServer = await api.todos.list(listId, AbortSignal.timeout(LANDED_CHECK_TIMEOUT)).catch(() => []);
    const landed = findLanded(onServer, known, placeholder);
    if (landed) return landed;
    throw err;
  }
}

function send(queryClient: QueryClient, write: TodoWrite): Promise<Todo | void> {
  switch (write.type) {
    case "create":
      return create(queryClient, write.listId, write.placeholder);
    case "update":
      return api.todos.update(write.listId, write.id, write.patch);
    case "remove":
      return api.todos.remove(write.listId, write.id);
    case "clearCompleted":
      return api.todos.clearCompleted(write.listId);
    case "move":
      return api.todos.move(write.listId, write.todo.id, write.toListId);
  }
}

function cachedTodos(queryClient: QueryClient, listId: string): Todo[] {
  const overview = queryClient.getQueryData<Overview>(keys.overview);
  return queryClient.getQueryData<Todo[]>(keys.todos(listId)) ?? (overview ? todosIn(overview, listId) : []);
}

function changeTodos(queryClient: QueryClient, listId: string, change: (todos: Todo[]) => Todo[]) {
  patch<Todo[]>(queryClient, keys.todos(listId), change);
  patchOverviewList(queryClient, listId, change);
}

/** Notes fetches under way for these lists: they may have read the data before my write, so they can't be trusted. */
function distrustFetches(queryClient: QueryClient, listIds: string[]) {
  for (const id of listIds) if (isFetching(queryClient, keys.todos(id))) behind.add(id);
  if (isFetching(queryClient, keys.overview)) behind.add(OVERVIEW);
}

type Change = { listId: string; before: Todo[]; after: Todo[] };

/** Every todo write, from every view: shown at once in both caches, then sent. */
export const todoWriteOptions = (
  queryClient: QueryClient,
  me: Actor,
): UseMutationOptions<Todo | void, Error, TodoWrite, Change[]> => {
  /** A newer write to the same row is waiting, so the screen already shows something later than this result. */
  const isSuperseded = (write: TodoWrite) => {
    const row = rowOf(write);
    return row !== null && writesInFlight(queryClient, (other) => rowOf(other) === row) > 1;
  };

  return {
    mutationKey: TODO_WRITES,
    // One at a time, in the order they were made. One queue for all lists, because a move belongs to two of them.
    scope: { id: "todos" },
    mutationFn: (write) => send(queryClient, write),
    onMutate: async (write) => {
      const listIds = listsOf(write);
      distrustFetches(queryClient, listIds);
      await Promise.all([
        ...listIds.map((id) => queryClient.cancelQueries({ queryKey: keys.todos(id) })),
        queryClient.cancelQueries({ queryKey: keys.overview }),
      ]);
      const now = Date.now();
      return listIds.map((listId) => {
        const before = cachedTodos(queryClient, listId);
        const change = (todos: Todo[]) => applyWrite(todos, listId, write, me, now);
        changeTodos(queryClient, listId, change);
        return { listId, before, after: change(before) };
      });
    },
    onSuccess: (saved, write) => {
      if (!saved || isSuperseded(write)) return;
      for (const id of listsOf(write)) changeTodos(queryClient, id, (todos) => confirmWrite(todos, write, saved));
    },
    onError: (_err, write, changes = []) => {
      for (const id of listsOf(write)) behind.add(id);
      if (isSuperseded(write)) return;
      for (const { listId, before, after } of changes) {
        changeTodos(queryClient, listId, (todos) => undoWrite(todos, before, after));
      }
    },
    onSettled: (_saved, _err, write) => {
      const listIds = listsOf(write);
      distrustFetches(queryClient, listIds);
      // This write still counts as in flight here, so 1 means it is the last one.
      for (const id of listIds) {
        if (behind.has(id) && writesTo(queryClient, id) === 1) refreshTodosSoon(queryClient, id);
      }
      if (behind.has(OVERVIEW) && writesInFlight(queryClient) === 1) {
        behind.delete(OVERVIEW);
        void reload(queryClient, keys.overview);
      }
    },
  };
};
