import type { Actor, Todo } from "../shared/schemas";
import type { Filter } from "./types";

// Pure rules shared by the two task tables (one list, and the Master List).

export const filterLabel: Record<Filter, string> = {
  all: "All statuses",
  active: "Active",
  completed: "Completed",
};

export const matchesFilter = (todo: Todo, filter: Filter) =>
  filter === "all" ? true : filter === "active" ? !todo.completed : todo.completed;

export const countByFilter = (todos: Todo[]): Record<Filter, number> => ({
  all: todos.length,
  active: todos.filter((t) => !t.completed).length,
  completed: todos.filter((t) => t.completed).length,
});

/** Who added or completed something, from my point of view. */
export const actorLabel = (actor: Actor | null, meId: string) =>
  actor ? (actor.id === meId ? "you" : actor.name) : null;

export const shortDay = (ts: number) =>
  new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function relativeTime(ts: number, now = Date.now()) {
  const min = Math.round((now - ts) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hrs = Math.round(min / 60);
  return hrs < 24 ? `${hrs}h ago` : shortDay(ts);
}
