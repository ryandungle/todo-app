import type { List, OverviewTodo } from "../shared/schemas";

/**
 * List id -> number of items other members added since I last opened that list.
 * `excludeListId` (the list open right now) always counts 0: what you are looking at is not new.
 */
export const newCountsByList = (
  todos: OverviewTodo[],
  lists: List[],
  meId: string,
  excludeListId?: string | null,
): Record<string, number> =>
  Object.fromEntries(
    lists.map((l) => [
      l.id,
      l.id === excludeListId
        ? 0
        : todos.filter((t) => t.listId === l.id && t.createdBy?.id !== meId && t.createdAt > (l.lastSeenAt ?? 0))
            .length,
    ]),
  );
