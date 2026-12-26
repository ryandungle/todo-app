import { describe, expect, it } from "vitest";
import { count, createList, createTodo, createUser, db, ownership, raceBefore, send, transferTo } from "./helpers";

describe("GET /api/lists", () => {
  it("returns each list with its own member count", async () => {
    const [owner, a, b] = await Promise.all([createUser(), createUser(), createUser()]);
    const shared = await createList(owner, [a, b]);
    const solo = await createList(owner);
    const { status, body } = await send(owner, "GET", "/lists");
    expect(status).toBe(200);
    const counts = Object.fromEntries(body.map((l: { id: string; memberCount: number }) => [l.id, l.memberCount]));
    expect(counts).toEqual({ [shared]: 3, [solo]: 1 });
  });

  it("never scans the whole list_member table", async () => {
    const owner = await createUser();
    await createList(owner);
    const queries: string[] = [];
    const spy = {
      prepare: (query: string) => {
        queries.push(query);
        return db.prepare(query);
      },
    } as D1Database;
    expect((await send(owner, "GET", "/lists", { db: spy })).status).toBe(200);

    const query = queries.find((q) => q.includes("count(*)") && q.includes("list_member"));
    expect(query).toBeDefined();
    const params = Array<string>(query!.split("?").length - 1).fill(owner.id);
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...params)
      .all<{ detail: string }>();
    const steps = plan.results.map((r) => r.detail);
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.filter((s) => s.startsWith("SCAN"))).toEqual([]);
  });

  it("gives a user with no lists one Personal list", async () => {
    const user = await createUser();
    const first = await send(user, "GET", "/lists");
    expect(first.body).toMatchObject([{ name: "Personal", ownerId: user.id, role: "owner", memberCount: 1 }]);
    const second = await send(user, "GET", "/lists");
    expect(second.body).toEqual(first.body);
  });

  it("creates only one Personal list when two first loads race", async () => {
    const user = await createUser();
    const racing = raceBefore(/^insert into "list"/i, () => send(user, "GET", "/lists"));
    const res = await send(user, "GET", "/lists", { db: racing });
    expect(res.body).toHaveLength(1);
    expect(await count("list WHERE owner_id = ?", user.id)).toBe(1);
    expect(await count("list_member WHERE user_id = ?", user.id)).toBe(1);
  });
});

describe("list quota", () => {
  const message = (n: number) =>
    `You've reached your limit of ${n} ${n === 1 ? "list" : "lists"}. Delete one or ask the admin for more.`;

  it.each([
    ["/lists", { name: "Extra" }],
    ["/lists/with-todos", { name: "Extra", titles: ["One"] }],
  ])("POST %s is refused at the limit and allowed below it", async (path, body) => {
    const user = await createUser({ quota: 2 });
    await createList(user);
    expect((await send(user, "POST", path, { body })).status).toBe(201);
    const refused = await send(user, "POST", path, { body });
    expect(refused).toEqual({ status: 403, body: { error: message(2) } });
    expect(await count("list WHERE owner_id = ?", user.id)).toBe(2);
  });

  it("counts only owned lists and uses the singular for a limit of one", async () => {
    const [user, other] = await Promise.all([createUser({ quota: 1 }), createUser()]);
    await createList(other, [user]);
    expect((await send(user, "POST", "/lists", { body: { name: "Mine" } })).status).toBe(201);
    const refused = await send(user, "POST", "/lists", { body: { name: "Extra" } });
    expect(refused).toEqual({ status: 403, body: { error: message(1) } });
  });
});

describe("transfer", () => {
  const conflict = { status: 409, body: { error: "The list changed while transferring. Reload and try again." } };

  it("hands the list over and keeps the old owner as an editor", async () => {
    const [owner, editor] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner, [editor]);
    const res = await send(owner, "POST", `/lists/${listId}/transfer`, { body: { userId: editor.id } });
    expect(res).toEqual({ status: 200, body: { ok: true } });
    expect(await ownership(listId)).toEqual({ ownerId: editor.id, ownerRows: [editor.id] });
    expect(await count("list_member WHERE list_id = ? AND user_id = ? AND role = 'editor'", listId, owner.id)).toBe(1);
  });

  it("refuses a target who is not a member, and yourself", async () => {
    const [owner, stranger] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner);
    const path = `/lists/${listId}/transfer`;
    expect((await send(owner, "POST", path, { body: { userId: stranger.id } })).status).toBe(404);
    expect((await send(owner, "POST", path, { body: { userId: owner.id } })).status).toBe(400);
    expect(await ownership(listId)).toEqual({ ownerId: owner.id, ownerRows: [owner.id] });
  });

  it("leaves exactly one owner when two transfers run in parallel", async () => {
    const [owner, a, b] = await Promise.all([createUser(), createUser(), createUser()]);
    const listId = await createList(owner, [a, b]);
    const results = await Promise.all(
      [a, b].map((target) => send(owner, "POST", `/lists/${listId}/transfer`, { body: { userId: target.id } })),
    );
    // The loser gets 409, or 403 if the winner finished before its owner check ran.
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409 || r.status === 403)).toHaveLength(1);
    const { ownerId, ownerRows } = await ownership(listId);
    expect(ownerRows).toEqual([ownerId]);
    expect(ownerId).toBe(results[0]!.status === 200 ? a.id : b.id);
  });

  it("changes nothing and returns 409 when another transfer wins first", async () => {
    const [owner, a, b] = await Promise.all([createUser(), createUser(), createUser()]);
    const listId = await createList(owner, [a, b]);
    const path = `/lists/${listId}/transfer`;
    const racing = raceBefore(/^update "list/i, () => send(owner, "POST", path, { body: { userId: a.id } }));
    expect(await send(owner, "POST", path, { body: { userId: b.id }, db: racing })).toEqual(conflict);
    expect(await ownership(listId)).toEqual({ ownerId: a.id, ownerRows: [a.id] });
  });

  it("changes nothing and returns 409 when the target leaves first", async () => {
    const [owner, editor] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner, [editor]);
    const racing = raceBefore(/^update "list/i, () => send(editor, "DELETE", `/lists/${listId}/members/${editor.id}`));
    const res = await send(owner, "POST", `/lists/${listId}/transfer`, { body: { userId: editor.id }, db: racing });
    expect(res).toEqual(conflict);
    expect(await ownership(listId)).toEqual({ ownerId: owner.id, ownerRows: [owner.id] });
  });
});

describe("single owner per list", () => {
  it("is enforced by the database", async () => {
    const [owner, editor] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner, [editor]);
    const promote = db
      .prepare("UPDATE list_member SET role = 'owner' WHERE list_id = ? AND user_id = ?")
      .bind(listId, editor.id)
      .run();
    await expect(promote).rejects.toThrow(/UNIQUE constraint failed/);
  });
});

describe("a transfer landing mid-request", () => {
  const changed = (action: string) => ({
    status: 409,
    body: { error: `The list changed while ${action}. Reload and try again.` },
  });

  it.each(["leaving", "being removed"])("keeps the new owner when they were %s", async (how) => {
    const [owner, editor] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner, [editor]);
    const racing = raceBefore(/^delete from "list_member"/i, () => transferTo(listId, owner, editor));
    const caller = how === "leaving" ? editor : owner;
    const res = await send(caller, "DELETE", `/lists/${listId}/members/${editor.id}`, { db: racing });
    expect(res).toEqual({ status: 404, body: { error: "Not found" } });
    expect(await ownership(listId)).toEqual({ ownerId: editor.id, ownerRows: [editor.id] });
  });

  it("stops the old owner's delete", async () => {
    const [owner, editor] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner, [editor]);
    const todoId = await createTodo(listId);
    const racing = raceBefore(/^delete from "list"/i, () => transferTo(listId, owner, editor));
    expect(await send(owner, "DELETE", `/lists/${listId}`, { db: racing })).toEqual(changed("deleting"));
    expect(await ownership(listId)).toEqual({ ownerId: editor.id, ownerRows: [editor.id] });
    expect(await count("todos WHERE id = ? AND list_id = ?", todoId, listId)).toBe(1);
  });

  it.each(["source", "target"])("stops the whole merge when the %s changes hands", async (which) => {
    const [owner, editor] = await Promise.all([createUser(), createUser()]);
    const target = await createList(owner, [editor]);
    const sources = [await createList(owner, [editor]), await createList(owner, [editor])];
    // The same title everywhere, so the merge would also want to remove duplicates.
    const all = [target, ...sources];
    for (const listId of all) await createTodo(listId);
    const moved = which === "source" ? sources[0]! : target;
    const racing = raceBefore(/^update "todos"/i, () => transferTo(moved, owner, editor));
    const res = await send(owner, "POST", `/lists/${target}/merge`, { body: { sourceListIds: sources }, db: racing });
    expect(res).toEqual({ status: 409, body: { error: "A list changed while merging. Reload and try again." } });
    for (const listId of all) {
      const newOwner = listId === moved ? editor : owner;
      expect(await ownership(listId)).toEqual({ ownerId: newOwner.id, ownerRows: [newOwner.id] });
      expect(await count("todos WHERE list_id = ?", listId)).toBe(1);
      expect(await count("list_member WHERE list_id = ?", listId)).toBe(2);
    }
  });
});

describe("merge", () => {
  it("moves todos, drops duplicate titles and deletes the sources", async () => {
    const owner = await createUser();
    const [target, source] = [await createList(owner), await createList(owner)];
    await createTodo(target, "Milk");
    await createTodo(source, "Milk");
    await createTodo(source, "Eggs");
    const res = await send(owner, "POST", `/lists/${target}/merge`, { body: { sourceListIds: [source] } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ removedDuplicates: 1, deletedLists: [source] });
    const left = await send(owner, "GET", `/lists/${target}/todos`);
    expect(left.body.map((t: { title: string }) => t.title).sort()).toEqual(["Eggs", "Milk"]);
    expect(await count("list WHERE id = ?", source)).toBe(0);
  });

  it("stays under D1's parameter limit with 20 sources and many duplicates", async () => {
    const owner = await createUser({ quota: 50 });
    const target = await createList(owner);
    const sources = await Promise.all(Array.from({ length: 20 }, () => createList(owner)));
    await Promise.all([target, ...sources].flatMap((id) => Array.from({ length: 6 }, (_, i) => createTodo(id, `Todo ${i}`))));
    const res = await send(owner, "POST", `/lists/${target}/merge`, { body: { sourceListIds: sources } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ removedDuplicates: 120 });
    expect(await count("todos WHERE list_id = ?", target)).toBe(6);
  });

  it("spares a duplicate that is moved to another list mid-merge", async () => {
    const owner = await createUser();
    const [target, source, elsewhere] = [await createList(owner), await createList(owner), await createList(owner)];
    await createTodo(target, "Milk");
    const duplicate = await createTodo(source, "Milk");
    const alsoDuplicate = await createTodo(source, "Milk");
    const racing = raceBefore(/^update "todos"/i, () =>
      send(owner, "POST", `/lists/${source}/todos/${duplicate}/move`, { body: { toListId: elsewhere } }),
    );
    const res = await send(owner, "POST", `/lists/${target}/merge`, { body: { sourceListIds: [source] }, db: racing });
    expect(res.status).toBe(200);
    expect(await count("todos WHERE id = ? AND list_id = ?", duplicate, elsewhere)).toBe(1);
    expect(await count("todos WHERE id = ?", alsoDuplicate)).toBe(0);
    expect(await count("todos WHERE list_id = ?", target)).toBe(1);
  });

  it("refuses source lists the caller does not own, even as a member", async () => {
    const [owner, other] = await Promise.all([createUser(), createUser()]);
    const [target, mine, notMine] = [await createList(owner), await createList(owner), await createList(other, [owner])];
    await createTodo(notMine);
    const res = await send(owner, "POST", `/lists/${target}/merge`, { body: { sourceListIds: [mine, notMine] } });
    expect(res).toEqual({ status: 404, body: { error: "One of the selected lists no longer exists." } });
    expect(await ownership(notMine)).toEqual({ ownerId: other.id, ownerRows: [other.id] });
    expect(await count("todos WHERE list_id = ?", notMine)).toBe(1);
    expect(await count("list WHERE id = ?", mine)).toBe(1);
  });
});

describe("races that used to be 500s", () => {
  it.each([
    ["member", "members", /^insert into "list_member"/i],
    ["todo", "todos", /^insert into "todos"/i],
  ])("adding a %s to a list deleted mid-request gives 404", async (_what, route, pattern) => {
    const [owner, target] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner);
    const racing = raceBefore(pattern, () => db.prepare("DELETE FROM list WHERE id = ?").bind(listId).run());
    const body = route === "members" ? { email: target.email } : { title: "Late" };
    const res = await send(owner, "POST", `/lists/${listId}/${route}`, { body, db: racing });
    expect(res).toEqual({ status: 404, body: { error: "Not found" } });
  });

  it("adding the same member in parallel adds them once and answers 409 to the rest", async () => {
    const [owner, target] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => send(owner, "POST", `/lists/${listId}/members`, { body: { email: target.email } })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status !== 201)).toEqual(
      Array(5).fill({ status: 409, body: { error: "Already a member" } }),
    );
    expect(await count("list_member WHERE list_id = ? AND user_id = ?", listId, target.id)).toBe(1);
  });

  it("moving a todo to a list deleted mid-request gives 404 and leaves it where it was", async () => {
    const owner = await createUser();
    const [from, to] = [await createList(owner), await createList(owner)];
    const todoId = await createTodo(from);
    const racing = raceBefore(/^update "todos"/i, () => db.prepare("DELETE FROM list WHERE id = ?").bind(to).run());
    const res = await send(owner, "POST", `/lists/${from}/todos/${todoId}/move`, { body: { toListId: to }, db: racing });
    expect(res).toEqual({ status: 404, body: { error: "Not found" } });
    expect(await count("todos WHERE id = ? AND list_id = ?", todoId, from)).toBe(1);
  });

  // The trigger fires inside the route's UPDATE, so the todo is gone before the route reads it back.
  it.each([
    ["deleted", () => "DELETE FROM todos WHERE id = NEW.id"],
    ["moved", (otherList: string) => `UPDATE todos SET list_id = '${otherList}' WHERE id = NEW.id`],
  ])("PATCH on a todo that is %s mid-request gives 404", async (name, action) => {
    const [owner, other] = await Promise.all([createUser(), createUser()]);
    const listId = await createList(owner);
    const otherList = await createList(other);
    const todoId = await createTodo(listId);
    await db
      .prepare(
        `CREATE TRIGGER race_${name} AFTER UPDATE OF title ON todos WHEN NEW.id = '${todoId}' BEGIN ${action(otherList)}; END`,
      )
      .run();
    const res = await send(owner, "PATCH", `/lists/${listId}/todos/${todoId}`, { body: { title: "Late" } });
    await db.prepare(`DROP TRIGGER race_${name}`).run();
    expect(res).toEqual({ status: 404, body: { error: "Not found" } });
  });
});
