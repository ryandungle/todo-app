import { expect, it, vi } from "vitest";
import { bindings, count, createList, createUser, raceBefore, request, send, transferTo, type TestUser } from "./helpers";

/** Opens the list's WebSocket as `user` and records what the server does to it. */
async function connect(user: TestUser, listId: string, headers: Record<string, string> = {}) {
  return track(await request(user, "GET", `/lists/${listId}/ws`, { headers: { Upgrade: "websocket", ...headers } }));
}

function track(res: Response) {
  expect(res.status).toBe(101);
  const ws = res.webSocket!;
  const messages: unknown[] = [];
  ws.addEventListener("message", (e) => {
    messages.push(JSON.parse(String(e.data)));
  });
  const closed = new Promise<number>((resolve) => ws.addEventListener("close", (e) => resolve(e.code)));
  ws.accept();
  return {
    messages,
    /** The close code, or "open" if the server hasn't closed it shortly after. */
    outcome: () => Promise.race([closed, new Promise<"open">((resolve) => setTimeout(resolve, 300, "open"))]),
  };
}

const roomOf = (listId: string) => bindings.LIST_ROOM.get(bindings.LIST_ROOM.idFromName(listId));

it("closes only the removed member's sockets, after telling them to refetch their lists", async () => {
  const [owner, removed, stays] = await Promise.all([createUser(), createUser(), createUser()]);
  const listId = await createList(owner, [removed, stays]);
  // The second tab claims to be someone else; the tag must come from the session, not the request.
  const tabs = [await connect(removed, listId), await connect(removed, listId, { "X-User-Id": stays.id })];
  const others = [await connect(owner, listId), await connect(stays, listId)];

  expect((await send(owner, "DELETE", `/lists/${listId}/members/${removed.id}`)).status).toBe(204);

  expect(await Promise.all(tabs.map((t) => t.outcome()))).toEqual([4403, 4403]);
  expect(await Promise.all(others.map((t) => t.outcome()))).toEqual(["open", "open"]);
  for (const tab of tabs) expect(tab.messages).toContainEqual({ type: "list", listId });
});

it("closes a member's sockets when they leave", async () => {
  const [owner, editor] = await Promise.all([createUser(), createUser()]);
  const listId = await createList(owner, [editor]);
  const tab = await connect(editor, listId);
  expect((await send(editor, "DELETE", `/lists/${listId}/members/${editor.id}`)).status).toBe(204);
  expect(await tab.outcome()).toBe(4403);
});

it("keeps a member's sockets open when a transfer to them beats their removal", async () => {
  const [owner, editor] = await Promise.all([createUser(), createUser()]);
  const listId = await createList(owner, [editor]);
  const tab = await connect(editor, listId);
  const racing = raceBefore(/^delete from "list_member"/i, () => transferTo(listId, owner, editor));
  expect((await send(owner, "DELETE", `/lists/${listId}/members/${editor.id}`, { db: racing })).status).toBe(404);
  expect(await tab.outcome()).toBe("open");
});

it("closes every socket when a list is deleted", async () => {
  const [owner, editor] = await Promise.all([createUser(), createUser()]);
  const listId = await createList(owner, [editor]);
  const tabs = [await connect(owner, listId), await connect(editor, listId)];
  expect((await send(owner, "DELETE", `/lists/${listId}`)).status).toBe(204);
  expect(await Promise.all(tabs.map((t) => t.outcome()))).toEqual([4403, 4403]);
  for (const tab of tabs) expect(tab.messages).toContainEqual({ type: "list", listId });
});

it("closes a merge's source lists but not its target", async () => {
  const owner = await createUser();
  const [target, source] = [await createList(owner), await createList(owner)];
  const [targetTab, sourceTab] = [await connect(owner, target), await connect(owner, source)];
  const res = await send(owner, "POST", `/lists/${target}/merge`, { body: { sourceListIds: [source] } });
  expect(res.status).toBe(200);
  expect(await sourceTab.outcome()).toBe(4403);
  expect(await targetTab.outcome()).toBe("open");
});

it.each([
  ["ban", "/auth/admin/ban-user"],
  ["delete", "/auth/admin/remove-user"],
])("closes a user's sockets on every list when an admin %ss them", async (_name, path) => {
  const [admin, target, other] = await Promise.all([createUser({ role: "admin" }), createUser(), createUser()]);
  const lists = [await createList(target), await createList(target, [other]), await createList(other, [target])];
  const tabs = await Promise.all(lists.map((id) => connect(target, id)));
  const otherTab = await connect(other, lists[2]!);
  expect((await send(admin, "POST", path, { body: { userId: target.id } })).status).toBe(200);
  expect(await Promise.all(tabs.map((t) => t.outcome()))).toEqual([4403, 4403, 4403]);
  expect(await otherTab.outcome()).toBe("open");
});

it("copes with untagged sockets that were open before tags existed", async () => {
  const [owner, editor] = await Promise.all([createUser(), createUser()]);
  const listId = await createList(owner, [editor]);
  // Straight to the room without the Worker's user id, as the previous version connected.
  const tab = track(await roomOf(listId).fetch("http://room/", { headers: { Upgrade: "websocket" } }));

  // Nobody can say whose it is, so removing one member leaves it alone.
  expect((await send(owner, "DELETE", `/lists/${listId}/members/${editor.id}`)).status).toBe(204);
  expect(await tab.outcome()).toBe("open");
  // Deleting the list closes it with the rest.
  expect((await send(owner, "DELETE", `/lists/${listId}`)).status).toBe(204);
  expect(await tab.outcome()).toBe(4403);
});

it("finishes the request when the list's room is failing", async () => {
  const down = () => Promise.reject(new Error("room down"));
  const rooms = {
    idFromName: (name: string) => bindings.LIST_ROOM.idFromName(name),
    get: () => ({ broadcast: down, disconnect: down }),
  } as unknown as typeof bindings.LIST_ROOM;
  const [owner, editor] = await Promise.all([createUser(), createUser()]);
  const listId = await createList(owner, [editor]);
  // `send` waits for background work and rejects if any of it does.
  expect((await send(owner, "PATCH", `/lists/${listId}`, { body: { name: "New" }, rooms })).status).toBe(200);
  expect((await send(owner, "DELETE", `/lists/${listId}/members/${editor.id}`, { rooms })).status).toBe(204);
});

it("still ends a banned user's sessions when their sockets can't be looked up", async () => {
  const [admin, target] = await Promise.all([createUser({ role: "admin" }), createUser()]);
  const failing = raceBefore(/^select "list_id" from "list_member"/i, () => Promise.reject(new Error("lookup failed")));
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const res = await send(admin, "POST", "/auth/admin/ban-user", { body: { userId: target.id }, db: failing });
  expect(res.status).toBe(200);
  await vi.waitFor(() =>
    expect(log).toHaveBeenCalledWith("[ban] closing sockets failed", expect.any(String), expect.any(Error)),
  );
  log.mockRestore();
  expect(await count("session WHERE user_id = ?", target.id)).toBe(0);
});
