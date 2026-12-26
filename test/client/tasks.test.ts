import { describe, expect, it } from "vitest";
import type { Todo } from "../../src/shared/schemas";
import { actorLabel, countByFilter, matchesFilter, relativeTime, shortDay } from "../../src/client/tasks";

const todo = (completed: boolean): Todo => ({
  id: crypto.randomUUID(),
  title: "t",
  completed,
  createdAt: 0,
  createdBy: null,
  completedBy: null,
  completedAt: null,
});

describe("task table rules", () => {
  it("filters and counts by status", () => {
    const todos = [todo(false), todo(true), todo(true)];
    expect(countByFilter(todos)).toEqual({ all: 3, active: 1, completed: 2 });
    for (const filter of ["all", "active", "completed"] as const) {
      expect(todos.filter((t) => matchesFilter(t, filter))).toHaveLength(countByFilter(todos)[filter]);
    }
  });

  it("calls me 'you'", () => {
    const actor = { id: "a", name: "Ann" };
    expect(actorLabel(actor, "a")).toBe("you");
    expect(actorLabel(actor, "b")).toBe("Ann");
    expect(actorLabel(null, "a")).toBeNull();
  });

  it("shows recent times as an age and older ones as a day", () => {
    const now = Date.UTC(2026, 5, 15, 12);
    expect(relativeTime(now - 10_000, now)).toBe("just now");
    expect(relativeTime(now - 5 * 60_000, now)).toBe("5m ago");
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe("3h ago");
    expect(relativeTime(now - 48 * 3_600_000, now)).toBe(shortDay(now - 48 * 3_600_000));
  });
});
