import { beforeAll, describe, expect, it } from "vitest";
import { createList, createTodo, createUser, db, send, type TestUser } from "./helpers";

let owner: TestUser;
let editor: TestUser;
let stranger: TestUser;
let listId: string;
let todoId: string;

beforeAll(async () => {
  [owner, editor, stranger] = await Promise.all([createUser(), createUser(), createUser()]);
  listId = await createList(owner, [editor]);
  todoId = await createTodo(listId);
});

const ownerOnly = () =>
  [
    ["PATCH", `/lists/${listId}`, { name: "Renamed" }],
    ["DELETE", `/lists/${listId}`, undefined],
    ["POST", `/lists/${listId}/merge`, { sourceListIds: ["x"] }],
    ["POST", `/lists/${listId}/transfer`, { userId: editor.id }],
    ["POST", `/lists/${listId}/members`, { email: stranger.email }],
  ] as const;

const memberRoutes = () =>
  [
    ["GET", `/lists/${listId}/members`, undefined],
    ["GET", `/lists/${listId}/todos`, undefined],
    ["GET", `/lists/${listId}/ws`, undefined],
    ["POST", `/lists/${listId}/seen`, undefined],
    ["POST", `/lists/${listId}/todos`, { title: "Nope" }],
    ["PATCH", `/lists/${listId}/todos/${todoId}`, { title: "Nope" }],
    ["POST", `/lists/${listId}/todos/${todoId}/move`, { toListId: listId }],
    ["DELETE", `/lists/${listId}/todos/${todoId}`, undefined],
    ["DELETE", `/lists/${listId}/todos`, undefined],
    ["DELETE", `/lists/${listId}/members/${editor.id}`, undefined],
  ] as const;

describe("list access", () => {
  it("rejects a signed-out caller and a forged session cookie", async () => {
    const forged = { ...owner, cookie: owner.cookie.replace(/\.[^.]*$/, ".forged") };
    expect((await send(null, "GET", "/lists")).status).toBe(401);
    expect((await send(forged, "GET", "/lists")).status).toBe(401);
  });

  it("gives non-members 404 on every list route", async () => {
    for (const [method, path, body] of [...memberRoutes(), ...ownerOnly()]) {
      const res = await send(stranger, method, path, { body });
      expect([method, path, res.status]).toEqual([method, path, 404]);
    }
  });

  it("gives editors 403 on every owner-only route", async () => {
    for (const [method, path, body] of ownerOnly()) {
      const res = await send(editor, method, path, { body });
      expect([method, path, res.status]).toEqual([method, path, 403]);
    }
    const removeOwner = await send(editor, "DELETE", `/lists/${listId}/members/${owner.id}`);
    expect(removeOwner.status).toBe(403);
  });

  it("does not expose or change a todo through another list's URL", async () => {
    const otherList = await createList(stranger);
    const path = `/lists/${otherList}/todos/${todoId}`;
    expect((await send(stranger, "PATCH", path, { body: { title: "Stolen" } })).status).toBe(404);
    expect((await send(stranger, "POST", `${path}/move`, { body: { toListId: otherList } })).status).toBe(404);
    expect((await send(stranger, "DELETE", path)).status).toBe(404);
    expect((await send(stranger, "GET", `/lists/${otherList}/todos`)).body).toEqual([]);

    const row = await db.prepare("SELECT list_id, title FROM todos WHERE id = ?").bind(todoId).first();
    expect(row).toEqual({ list_id: listId, title: "Buy milk" });
  });

  it("lets a member read and update the todo through its own list", async () => {
    const res = await send(editor, "PATCH", `/lists/${listId}/todos/${todoId}`, { body: { completed: true } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: todoId, completed: true, completedBy: { id: editor.id } });
  });
});

describe("admin access", () => {
  it("gives everyone but admins 404 on /api/admin/*", async () => {
    const quotaPath = `/admin/users/${owner.id}/quota`;
    for (const user of [null, owner]) {
      expect((await send(user, "GET", "/admin/users")).status).toBe(404);
      expect((await send(user, "PATCH", quotaPath, { body: { listQuota: 99 } })).status).toBe(404);
    }
    const quota = await db.prepare("SELECT list_quota FROM user WHERE id = ?").bind(owner.id).first("list_quota");
    expect(quota).toBe(5);

    const admin = await createUser({ role: "admin" });
    expect((await send(admin, "GET", "/admin/users")).status).toBe(200);
  });
});
