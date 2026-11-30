/** What merging needs to know about a todo. */
export type MergeTodo = {
  id: string;
  listId: string;
  title: string;
  completed: boolean;
  createdAt: number;
};

export type MergeGroup = { title: string; survivorId: string; removedIds: string[] };

export type MergePlan = {
  /** Titles that appear more than once, with the copy that stays. */
  groups: MergeGroup[];
  /** Every todo that is deleted as a duplicate. */
  removeIds: string[];
  /** Source todos that survive and move into the target. */
  moveCount: number;
};

/** Two titles are duplicates when they match after trimming, lowercasing and collapsing whitespace. */
export const normalizeTitle = (title: string): string => title.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Plans a merge of `todos` (the target's plus every source's) into `targetListId`.
 * Per duplicate group the survivor is a done copy first, then the target's copy, then the oldest.
 */
export function planMerge(targetListId: string, todos: readonly MergeTodo[]): MergePlan {
  const rank = (a: MergeTodo, b: MergeTodo) =>
    Number(b.completed) - Number(a.completed) ||
    Number(b.listId === targetListId) - Number(a.listId === targetListId) ||
    a.createdAt - b.createdAt ||
    a.id.localeCompare(b.id);

  // A local Map keeps grouping linear; nothing outside this function sees it change.
  const byTitle = todos.reduce((acc, t) => {
    const key = normalizeTitle(t.title);
    return acc.set(key, [...(acc.get(key) ?? []), t]);
  }, new Map<string, MergeTodo[]>());
  const groups = [...byTitle.values()]
    .filter((copies) => copies.length > 1)
    .map((copies): MergeGroup => {
      const [survivor, ...rest] = [...copies].sort(rank);
      return { title: survivor.title, survivorId: survivor.id, removedIds: rest.map((t) => t.id) };
    });

  const removeIds = groups.flatMap((g) => g.removedIds);
  const removed = new Set(removeIds);
  const moveCount = todos.filter((t) => t.listId !== targetListId && !removed.has(t.id)).length;
  return { groups, removeIds, moveCount };
}
