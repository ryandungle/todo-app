import { expect, it } from "vitest";
import {
  count,
  createList,
  createTodo,
  createUser,
  db,
  ownership,
  raceBefore,
  send,
  transferTo,
  type TestUser,
} from "./helpers";

const removeUser = (admin: TestUser, userId: string, racing?: D1Database) =>
  send(admin, "POST", "/auth/admin/remove-user", { body: { userId }, db: racing });

it("hands shared lists to the earliest-joined member and deletes solo lists", async () => {
  const [admin, leaving, first, second] = await Promise.all([
    createUser({ role: "admin" }),
    createUser(),
    createUser(),
    createUser(),
  ]);
  const shared = await createList(leaving, [first, second]);
  const alsoShared = await createList(leaving, [second, first]);
  const solo = await createList(leaving);
  const sharedTodos = [await createTodo(shared), await createTodo(shared)];
  await createTodo(solo);

  expect((await removeUser(admin, leaving.id)).status).toBe(200);

  expect(await count("user WHERE id = ?", leaving.id)).toBe(0);
  expect(await ownership(shared)).toEqual({ ownerId: first.id, ownerRows: [first.id] });
  expect(await ownership(alsoShared)).toEqual({ ownerId: second.id, ownerRows: [second.id] });
  expect(await count("list_member WHERE list_id = ?", shared)).toBe(2);
  const todos = await send(first, "GET", `/lists/${shared}/todos`);
  expect(todos.body.map((t: { id: string }) => t.id).sort()).toEqual(sharedTodos.sort());
  expect(await count("list WHERE id = ?", solo)).toBe(0);
  expect(await count("todos WHERE list_id = ?", solo)).toBe(0);
});

it("respects a transfer that lands while the user is being deleted", async () => {
  const [admin, leaving, first, second] = await Promise.all([
    createUser({ role: "admin" }),
    createUser(),
    createUser(),
    createUser(),
  ]);
  const listId = await createList(leaving, [first, second]);
  // Better Auth has already deleted the leaving user's sessions by now, so only a transfer that was past its
  // session check could still land here.
  const racing = raceBefore(/^delete from "list_member"/i, () => transferTo(listId, leaving, second));
  expect((await removeUser(admin, leaving.id, racing)).status).toBe(200);
  expect(await ownership(listId)).toEqual({ ownerId: second.id, ownerRows: [second.id] });
});

const leave = (listId: string, user: TestUser) =>
  db.prepare("DELETE FROM list_member WHERE list_id = ? AND user_id = ?").bind(listId, user.id).run();

it("falls back to the next member when the first in line leaves mid-delete", async () => {
  const [admin, leaving, first, second] = await Promise.all([
    createUser({ role: "admin" }),
    createUser(),
    createUser(),
    createUser(),
  ]);
  const listId = await createList(leaving, [first, second]);
  const todoId = await createTodo(listId);
  const racing = raceBefore(/^delete from "list_member"/i, () => leave(listId, first));
  expect((await removeUser(admin, leaving.id, racing)).status).toBe(200);
  expect(await ownership(listId)).toEqual({ ownerId: second.id, ownerRows: [second.id] });
  expect(await count("todos WHERE id = ?", todoId)).toBe(1);
});

it("keeps ownership and memberships consistent when the only other member leaves and the delete then fails", async () => {
  const [admin, leaving, only] = await Promise.all([createUser({ role: "admin" }), createUser(), createUser()]);
  const listId = await createList(leaving, [only]);
  const joined = await createList(only, [leaving]);
  const racing = raceBefore(/^delete from "list_member"/i, () => leave(listId, only));
  await db
    .prepare(
      `CREATE TRIGGER refuse_delete BEFORE DELETE ON user WHEN OLD.id = '${leaving.id}' BEGIN SELECT RAISE(ABORT, 'refused'); END`,
    )
    .run();
  const failed = await removeUser(admin, leaving.id, racing);
  await db.prepare("DROP TRIGGER refuse_delete").run();
  expect(failed.status).toBe(500);
  expect(await ownership(listId)).toEqual({ ownerId: leaving.id, ownerRows: [leaving.id] });
  expect(await ownership(joined)).toEqual({ ownerId: only.id, ownerRows: [only.id] });
  expect(await count("list_member WHERE list_id = ? AND user_id = ?", joined, leaving.id)).toBe(1);

  // Trying again finishes the job.
  expect((await removeUser(admin, leaving.id)).status).toBe(200);
  expect(await count("list WHERE id = ?", listId)).toBe(0);
});
