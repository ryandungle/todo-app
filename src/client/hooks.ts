import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Actor, List, Todo, UpdateTodoInput } from "../shared/schemas";
import { api } from "./api";
import { useFailures } from "./failures";
import { keys } from "./queryKeys";
import { countByFilter } from "./tasks";
import { isPendingTodo, placeholderTodo, uniqueTodos, type TodoWrite } from "./todoCache";
import { hasUnsavedWrites, reload, todoWriteOptions, todosQuery, writesSettled } from "./todoSync";

/** Only a safety net: room events and my own writes keep the overview current, one list at a time. */
const OVERVIEW_STALE_TIME = 5 * 60_000;
/** Nothing tells an open tab that someone shared a new list with it, so it asks. Pauses while the tab is hidden. */
const LISTS_REFETCH_INTERVAL = 60_000;

export function useOverview() {
  const query = useQuery({
    queryKey: keys.overview,
    queryFn: api.lists.overview,
    staleTime: OVERVIEW_STALE_TIME,
    select: uniqueTodos,
  });
  return { todos: query.data?.todos ?? [], isPending: query.isPending, error: query.error };
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

const invalidateLists = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: keys.lists, exact: true });

/** Drops lists I no longer have right away, so their panels unmount before any refetch could 404. */
function dropLists(queryClient: QueryClient, listIds: string[]) {
  queryClient.setQueryData<List[]>(keys.lists, (old) => old?.filter((l) => !listIds.includes(l.id)));
  for (const id of listIds) queryClient.removeQueries({ queryKey: ["lists", id] });
}

export function useLists() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: keys.lists,
    queryFn: api.lists.list,
    refetchInterval: LISTS_REFETCH_INTERVAL,
  });
  const invalidate = () => invalidateLists(queryClient);
  // It may have reached the server without us getting the answer.
  const onError = () => void invalidate();

  const create = useMutation({ mutationFn: api.lists.create, onSuccess: invalidate, onError });
  const rename = useMutation({
    mutationFn: ({ listId, name }: { listId: string; name: string }) =>
      api.lists.rename(listId, name),
    onSuccess: invalidate,
    onError,
  });
  const dropFromCache = (listId: string) => {
    dropLists(queryClient, [listId]);
    void invalidate();
  };
  const remove = useMutation({
    mutationFn: api.lists.remove,
    onSuccess: (_data, listId) => dropFromCache(listId),
    onError,
  });
  const leave = useMutation({
    mutationFn: ({ listId, userId }: { listId: string; userId: string }) =>
      api.members.remove(listId, userId),
    onSuccess: (_data, { listId }) => dropFromCache(listId),
    onError,
  });

  return {
    lists: query.data ?? [],
    isPending: query.isPending,
    error: query.error,
    actions: {
      create: (name: string) => create.mutateAsync(name),
      rename: (list: List, name: string) => rename.mutateAsync({ listId: list.id, name }),
      remove: (list: List) => remove.mutateAsync(list.id),
      leave: (list: List, userId: string) => leave.mutateAsync({ listId: list.id, userId }),
    },
  };
}

/** Marks a list as seen for me. Optimistic, so its badge clears at once; nothing extra is fetched. */
export function useMarkSeen() {
  const queryClient = useQueryClient();
  const setSeen = (listId: string, lastSeenAt: number) =>
    queryClient.setQueryData<List[]>(keys.lists, (old) =>
      old?.map((l) => (l.id === listId ? { ...l, lastSeenAt } : l)),
    );
  return useMutation({
    mutationFn: api.lists.markSeen,
    onMutate: async (listId) => {
      // An in-flight lists fetch would bring back the old value and flash the badge.
      // exact: ["lists"] is also the prefix of every list's todos/members queries, which must keep loading.
      const interrupted = queryClient.getQueryState(keys.lists)?.fetchStatus === "fetching";
      await queryClient.cancelQueries({ queryKey: keys.lists, exact: true });
      setSeen(listId, Date.now());
      return { interrupted };
    },
    // Keep the server's clock, which is the one todo createdAt values come from.
    onSuccess: (lastSeenAt, listId) => setSeen(listId, lastSeenAt),
    // The interrupted fetch may have been bringing a rename or a member change. After an error, resync our own write.
    onSettled: (_lastSeenAt, error, _listId, context) => {
      if (error || context?.interrupted) void invalidateLists(queryClient);
    },
  });
}

/** Merges sources into `listId`. The sources are gone afterwards, so their caches are dropped rather than refetched. */
export function useMergeLists() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, sourceListIds }: { listId: string; sourceListIds: string[] }) =>
      api.lists.merge(listId, { sourceListIds }),
    onSuccess: (_data, { listId, sourceListIds }) => {
      dropLists(queryClient, sourceListIds);
      // The target's todos also bring the overview up to date.
      return Promise.all([invalidateLists(queryClient), reload(queryClient, keys.todos(listId))]);
    },
    onError: (_err, { listId }) => {
      void invalidateLists(queryClient);
      void reload(queryClient, keys.todos(listId));
    },
  });
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

/**
 * The members of each of these lists, in order, fetched anew. Undefined while any of them is being fetched, so a cached
 * answer is never shown as current.
 */
export function useMembersOf(listIds: string[]) {
  return useQueries({
    queries: listIds.map((id) => ({
      queryKey: keys.members(id),
      queryFn: () => api.members.list(id),
      staleTime: 0,
      // Room events already report changes. Fetching on every return to the tab would only make the warning blink.
      refetchOnWindowFocus: false,
    })),
    combine: (results) =>
      results.every((r) => r.data && !r.isError && r.fetchStatus === "idle") ? results.map((r) => r.data!) : undefined,
  });
}

export function useMembers(listId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: keys.members(listId),
    queryFn: () => api.members.list(listId),
  });
  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.members(listId) }),
      invalidateLists(queryClient),
      queryClient.invalidateQueries({ queryKey: keys.collaborators }),
    ]);

  const add = useMutation({
    mutationFn: (email: string) => api.members.add(listId, email),
    onSuccess: () => invalidate(),
    onError: () => void invalidate(),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => api.members.remove(listId, userId),
    onSuccess: () => invalidate(),
    onError: () => void invalidate(),
  });

  return {
    members: query.data ?? [],
    isPending: query.isPending,
    error: query.error,
    isAdding: add.isPending,
    actions: {
      add: (email: string) => add.mutateAsync(email),
      remove: (userId: string) => remove.mutateAsync(userId),
    },
  };
}

/** Hands `listId` to another member. Room events update everyone else; this refreshes the caller's own badges and role. */
export function useTransferList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, userId }: { listId: string; userId: string }) => api.lists.transfer(listId, { userId }),
    onSuccess: (_data, { listId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.members(listId) }),
        invalidateLists(queryClient),
      ]),
  });
}

export function useCollaborators() {
  const query = useQuery({ queryKey: keys.collaborators, queryFn: api.lists.collaborators });
  return { collaborators: query.data ?? [] };
}

// ---------------------------------------------------------------------------
// Todos
// ---------------------------------------------------------------------------

/** Where failed adds and "Clear completed" are reported (see FailureNote). Other todo failures use the todo's id. */
export const addSpot = (listId: string) => `add:${listId}`;
export const clearSpot = (listId: string) => `clear:${listId}`;
export const MASTER_ADD_SPOT = "add:master";

/** A failed add may hold text that exists nowhere else, so its message stays longer. */
const FAILED_ADD_SHOWN_FOR = 15_000;

/** What didn't happen, for the message when an update fails. */
const failedUpdate = (title: string, { completed }: UpdateTodoInput) =>
  completed === undefined ? `Couldn't rename “${title}”` : `Couldn't mark “${title}” as ${completed ? "done" : "active"}`;

/** Every todo action, for any list. `me` lets optimistic updates show the right attribution before the server confirms. */
export function useTodoActions(me: Actor) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useMutation(todoWriteOptions(queryClient, me));
  const { run } = useFailures();

  /** For actions on an existing row. A row still being created can't be changed yet. */
  const writeRow = (todo: Todo, what: string, write: TodoWrite) => {
    if (!isPendingTodo(todo)) void run(todo.id, what, () => mutateAsync(write));
  };
  const update = (listId: string, todo: Todo, patch: UpdateTodoInput) =>
    writeRow(todo, failedUpdate(todo.title, patch), { type: "update", listId, id: todo.id, patch });

  return {
    /** Resolves to whether the todo was saved. */
    create: (listId: string, title: string, spot = addSpot(listId)) =>
      run(
        spot,
        `Couldn't add “${title}”`,
        () => mutateAsync({ type: "create", listId, placeholder: placeholderTodo(title, me) }),
        { keepEarlier: true, shownFor: FAILED_ADD_SHOWN_FOR },
      ),
    toggle: (listId: string, todo: Todo) => update(listId, todo, { completed: !todo.completed }),
    rename: (listId: string, todo: Todo, title: string) => update(listId, todo, { title }),
    remove: (listId: string, todo: Todo) =>
      writeRow(todo, `Couldn't delete “${todo.title}”`, { type: "remove", listId, id: todo.id }),
    move: (listId: string, todo: Todo, to: List) =>
      writeRow(todo, `Couldn't move “${todo.title}” to ${to.name}`, { type: "move", listId, todo, toListId: to.id }),
    clearCompleted: (list: List) =>
      void run(clearSpot(list.id), `Couldn't clear completed tasks in ${list.name}`, () =>
        mutateAsync({ type: "clearCompleted", listId: list.id }),
      ),
  };
}

/**
 * Runs an action that must not overtake my own queued todo writes, such as deleting their list. While `waiting`, it can
 * still be called off: with `cancel`, or by unmounting.
 */
export function useAfterWrites() {
  const queryClient = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const turn = useRef(0);
  const cancel = useCallback(() => {
    turn.current += 1;
    setWaiting(false);
  }, []);
  useEffect(() => cancel, [cancel]);

  const afterWrites = async (listIds: string[], action: () => Promise<unknown> | void) => {
    if (hasUnsavedWrites(queryClient, listIds)) {
      const mine = ++turn.current;
      setWaiting(true);
      await writesSettled(queryClient, listIds);
      if (turn.current !== mine) return;
      setWaiting(false);
    }
    await action();
  };

  return { waiting, afterWrites, cancel };
}

export function useTodos(listId: string) {
  const query = useQuery({ ...todosQuery(listId), enabled: listId !== "" });
  const todos = query.data ?? [];

  return {
    todos,
    isPending: query.isPending,
    isError: query.isError,
    hasData: query.dataUpdatedAt !== 0,
    isFetching: query.isFetching,
    error: query.error,
    counts: countByFilter(todos),
  };
}
