import type { Actor, List, Overview, OverviewTodo, Todo, UpdateTodoInput } from "../shared/schemas";

// Pure rules for the two places todos are cached: one array per list, and the overview with every list's todos.

/** One change to a list's todos. A move also touches `toListId`. */
export type TodoWrite =
  | { type: "create"; listId: string; placeholder: Todo }
  | { type: "update"; listId: string; id: string; patch: UpdateTodoInput }
  | { type: "remove"; listId: string; id: string }
  | { type: "clearCompleted"; listId: string }
  | { type: "move"; listId: string; todo: Todo; toListId: string };

const PLACEHOLDER_PREFIX = "optimistic-";

/** True while a newly created todo is waiting for the server to assign its real id. */
export const isPendingTodo = (todo: Todo) => todo.id.startsWith(PLACEHOLDER_PREFIX);

export const placeholderTodo = (title: string, me: Actor): Todo => ({
  id: `${PLACEHOLDER_PREFIX}${crypto.randomUUID()}`,
  title,
  completed: false,
  createdAt: Date.now(),
  createdBy: me,
  completedBy: null,
  completedAt: null,
});

export const listsOf = (write: TodoWrite): string[] =>
  write.type === "move" ? [write.listId, write.toListId] : [write.listId];

/** The one row a write is about, or null when it covers the whole list. */
export const rowOf = (write: TodoWrite): string | null => {
  switch (write.type) {
    case "create":
      return write.placeholder.id;
    case "move":
      return write.todo.id;
    case "clearCompleted":
      return null;
    default:
      return write.id;
  }
};

/** `listId`'s todos as they should look while `write` is on its way. `me` gives the attribution the server will add. */
export function applyWrite(todos: Todo[], listId: string, write: TodoWrite, me: Actor, now: number): Todo[] {
  switch (write.type) {
    case "create":
      return [write.placeholder, ...todos];
    case "update": {
      const { completed } = write.patch;
      const attribution =
        completed === undefined
          ? {}
          : completed
            ? { completedBy: me, completedAt: now }
            : { completedBy: null, completedAt: null };
      return todos.map((t) => (t.id === write.id ? { ...t, ...write.patch, ...attribution } : t));
    }
    case "remove":
      return todos.filter((t) => t.id !== write.id);
    case "clearCompleted":
      return todos.filter((t) => !t.completed);
    case "move": {
      const others = todos.filter((t) => t.id !== write.todo.id);
      return listId === write.toListId ? [write.todo, ...others] : others;
    }
  }
}

/**
 * Swaps the optimistic row for the todo the server saved. A refetch may already have brought the saved todo in, so a
 * new one replaces both its placeholder and any copy with its real id.
 */
export function confirmWrite(todos: Todo[], write: TodoWrite, saved: Todo): Todo[] {
  if (write.type !== "create") return todos.map((t) => (t.id === saved.id ? saved : t));
  return [saved, ...todos.filter((t) => t.id !== write.placeholder.id && t.id !== saved.id)];
}

/**
 * After an add got no answer: the todo it left on the server, if it did. `known` are the todos on screen when it was
 * sent, so an older task with the same title isn't mistaken for it.
 */
export function findLanded(onServer: Todo[], known: Todo[], placeholder: Todo): Todo | undefined {
  const knownIds = new Set(known.map((t) => t.id));
  return onServer.find(
    (t) =>
      !knownIds.has(t.id) && !t.completed && t.title === placeholder.title && t.createdBy?.id === placeholder.createdBy?.id,
  );
}

/** Takes back what one write did (`before` -> `after`) and keeps everything that changed around it since. */
export function undoWrite(todos: Todo[], before: Todo[], after: Todo[]): Todo[] {
  const beforeById = new Map(before.map((t) => [t.id, t]));
  const afterById = new Map(after.map((t) => [t.id, t]));
  const present = new Set(todos.map((t) => t.id));
  const removed = before.filter((t) => !afterById.has(t.id) && !present.has(t.id));
  const kept = todos.flatMap((t) => {
    const was = beforeById.get(t.id);
    const became = afterById.get(t.id);
    if (became === undefined || became === was) return [t];
    return was ? [was] : [];
  });
  return [...removed, ...kept];
}

export const todosIn = (overview: Overview, listId: string): OverviewTodo[] =>
  overview.todos.filter((t) => t.listId === listId);

/**
 * The overview with one list's todos replaced. Other lists are left alone even if they hold the same todo: after a
 * move the two lists arrive separately, in any order, and `uniqueTodos` hides the overlap until both have.
 */
export const overviewWithList = (overview: Overview, list: Pick<List, "id" | "name">, todos: Todo[]): Overview => ({
  todos: [
    ...todos.map((t) => ({ ...t, listId: list.id, listName: list.name })),
    ...overview.todos.filter((t) => t.listId !== list.id),
  ].sort((a, b) => b.createdAt - a.createdAt),
});

/** Drops todos of lists I no longer have and applies list renames. */
export function overviewForLists(overview: Overview, lists: List[]): Overview {
  const names = new Map(lists.map((l) => [l.id, l.name]));
  return {
    todos: overview.todos.flatMap((t) => {
      const listName = names.get(t.listId);
      return listName === undefined ? [] : [{ ...t, listName }];
    }),
  };
}

/** Keeps the first copy of each todo, which is the most recently patched one (see `overviewWithList`). */
export const uniqueTodos = (overview: Overview): Overview => ({
  todos: [
    ...overview.todos
      .reduce((byId, t) => (byId.has(t.id) ? byId : byId.set(t.id, t)), new Map<string, OverviewTodo>())
      .values(),
  ],
});
