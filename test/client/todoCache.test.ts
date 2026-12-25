import { describe, expect, it } from "vitest";
import type { List, Overview, Todo } from "../../src/shared/schemas";
import {
  applyWrite,
  confirmWrite,
  findLanded,
  overviewForLists,
  overviewWithList,
  placeholderTodo,
  undoWrite,
  uniqueTodos,
  type TodoWrite,
} from "../../src/client/todoCache";

const me = { id: "me", name: "Me" };

const todo = (id: string, over: Partial<Todo> = {}): Todo => ({
  id,
  title: id,
  completed: false,
  createdAt: 1,
  createdBy: me,
  completedBy: null,
  completedAt: null,
  ...over,
});

const list = (id: string, name = id): List => ({
  id,
  name,
  ownerId: "me",
  role: "owner",
  memberCount: 1,
  createdAt: 0,
  lastSeenAt: null,
});

const ids = (todos: Todo[]) => todos.map((t) => t.id);
const places = (overview: Overview) => uniqueTodos(overview).todos.map((t) => `${t.id}@${t.listName}`);

describe("confirming a new todo", () => {
  const placeholder = placeholderTodo("milk", me);
  const create: TodoWrite = { type: "create", listId: "A", placeholder };
  const saved = todo("real", { title: "milk" });

  it("swaps the placeholder for the saved todo", () => {
    expect(ids(confirmWrite([placeholder, todo("x")], create, saved))).toEqual(["real", "x"]);
  });

  it("leaves one row when a refetch already brought the saved todo in", () => {
    expect(ids(confirmWrite([placeholder, saved, todo("x")], create, saved))).toEqual(["real", "x"]);
    expect(ids(confirmWrite([saved, todo("x")], create, saved))).toEqual(["real", "x"]);
  });
});

it("recognises an add that landed, but not an older or finished task with the same title", () => {
  const placeholder = placeholderTodo("milk", me);
  const milk = (id: string, over: Partial<Todo> = {}) => todo(id, { title: "milk", ...over });
  const older = milk("older");
  expect(findLanded([older, milk("done", { completed: true })], [older], placeholder)).toBeUndefined();
  expect(findLanded([milk("theirs", { createdBy: { id: "them", name: "Them" } })], [], placeholder)).toBeUndefined();
  expect(findLanded([older, milk("new")], [older], placeholder)?.id).toBe("new");
});

describe("undoing a write", () => {
  const x = todo("x");
  const undo = (write: TodoWrite, before: Todo[], current: (after: Todo[]) => Todo[]) => {
    const after = applyWrite(before, "A", write, me, 5);
    return undoWrite(current(after), before, after);
  };

  it("restores the row and keeps what changed around it", () => {
    const result = undo({ type: "update", listId: "A", id: "x", patch: { completed: true } }, [x, todo("y")], (after) => [
      todo("new"),
      ...after.filter((t) => t.id !== "y"),
    ]);
    expect(result).toEqual([todo("new"), x]);
  });

  it("removes a placeholder and brings back removed rows, without duplicating them", () => {
    const placeholder = placeholderTodo("milk", me);
    expect(undo({ type: "create", listId: "A", placeholder }, [x], (after) => after)).toEqual([x]);
    expect(undo({ type: "remove", listId: "A", id: "x" }, [x], (after) => after)).toEqual([x]);
    expect(undo({ type: "remove", listId: "A", id: "x" }, [x], () => [x])).toEqual([x]);
  });
});

describe("patching the overview", () => {
  const overview = overviewWithList(
    overviewWithList({ todos: [] }, list("A"), [todo("a", { createdAt: 3 }), todo("x", { createdAt: 2 })]),
    list("B"),
    [todo("b", { createdAt: 1 })],
  );

  it("replaces one list's todos, newest first, with the list's name", () => {
    const next = overviewWithList(overview, list("B", "Beta"), [todo("b2", { createdAt: 9 })]);
    expect(places(next)).toEqual(["b2@Beta", "a@A", "x@A"]);
  });

  it("ends up with a moved todo in its new list, whichever list arrives first", () => {
    const from = (o: Overview) => overviewWithList(o, list("A"), [todo("a", { createdAt: 3 })]);
    const to = (o: Overview) =>
      overviewWithList(o, list("B"), [todo("x", { createdAt: 2 }), todo("b", { createdAt: 1 })]);
    expect(places(from(to(overview)))).toEqual(["a@A", "x@B", "b@B"]);
    expect(places(to(from(overview)))).toEqual(["a@A", "x@B", "b@B"]);
    // Halfway, with only the new list in: counted once, already in the new list.
    expect(places(to(overview))).toEqual(["a@A", "x@B", "b@B"]);
    // A late, outdated answer for the old list must not lose the todo for good.
    const stale = overviewWithList(to(overview), list("A"), [todo("a", { createdAt: 3 }), todo("x", { createdAt: 2 })]);
    expect(places(from(stale))).toEqual(["a@A", "x@B", "b@B"]);
  });

  it("follows renamed and lost lists", () => {
    expect(places(overviewForLists(overview, [list("A", "Alpha")]))).toEqual(["a@Alpha", "x@Alpha"]);
  });
});
