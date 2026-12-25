export const keys = {
  /** Also the prefix of every list's todos and members: pass `exact: true` when you mean only the lists. */
  lists: ["lists"] as const,
  overview: ["overview"] as const,
  collaborators: ["collaborators"] as const,
  todos: (listId: string) => ["lists", listId, "todos"] as const,
  members: (listId: string) => ["lists", listId, "members"] as const,
};
