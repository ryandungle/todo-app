import { hc } from "hono/client";
import {
  adminUserArraySchema,
  authConfigSchema,
  collaboratorsSchema,
  listArraySchema,
  listSchema,
  markSeenResultSchema,
  memberArraySchema,
  memberSchema,
  mergeResultSchema,
  overviewSchema,
  todoListSchema,
  todoSchema,
  type AdminUser,
  type AuthConfig,
  type Collaborator,
  type CreateListWithTodosInput,
  type CreateTodoInput,
  type List,
  type Member,
  type MergeListsInput,
  type MergeResult,
  type Overview,
  type Todo,
  type TransferListInput,
  type UpdateTodoInput,
} from "../shared/schemas";
import type { ApiType } from "../worker/index";
import { authClient } from "./auth-client";

const REQUEST_TIMEOUT = 15_000;

/** No usable answer: the request may or may not have taken effect. */
export class UncertainError extends Error {}

/** `fetch` that gives up after a while, body included, so one stuck request can't hold up everything behind it. */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    const res = await fetch(input, { ...init, signal });
    return new Response(res.status === 204 ? null : await res.text(), res);
  } catch (err) {
    if (init?.signal?.aborted) throw err;
    if (!timeout.aborted) throw new UncertainError("Couldn't reach the server.");
    const isRead = (init?.method ?? "GET") === "GET";
    throw new UncertainError(`The server took too long to answer${isRead ? "" : ", so this may not have been saved"}.`);
  }
};

const client = hc<ApiType>("/", { fetch: fetchWithTimeout });

async function fail(res: { status: number; json(): Promise<unknown> }, fallback: string): Promise<never> {
  // Session gone (signed out elsewhere, banned): refetch it so useAuth drops to the sign-in page.
  if (res.status === 401) authClient.$store.notify("$sessionSignal");
  const body = await res.json().catch(() => null);
  const message =
    body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error
      : fallback;
  throw res.status >= 500 ? new UncertainError(message) : new Error(message);
}

export const api = {
  async config(): Promise<AuthConfig> {
    const res = await client.api.config.$get();
    if (!res.ok) return fail(res, "Failed to load config");
    return authConfigSchema.parse(await res.json());
  },

  account: {
    async setPassword(newPassword: string): Promise<void> {
      const res = await client.api.account.password.$post({ json: { newPassword } });
      if (!res.ok) return fail(res, "Failed to set password");
    },
  },

  admin: {
    async users(): Promise<AdminUser[]> {
      const res = await client.api.admin.users.$get();
      if (!res.ok) return fail(res, "Failed to load users");
      return adminUserArraySchema.parse(await res.json());
    },
    async setQuota(userId: string, listQuota: number): Promise<void> {
      const res = await client.api.admin.users[":userId"].quota.$patch({ param: { userId }, json: { listQuota } });
      if (!res.ok) return fail(res, "Failed to update quota");
    },
  },

  lists: {
    async list(): Promise<List[]> {
      const res = await client.api.lists.$get();
      if (!res.ok) return fail(res, "Failed to load lists");
      return listArraySchema.parse(await res.json());
    },
    async overview(): Promise<Overview> {
      const res = await client.api.lists.overview.$get();
      if (!res.ok) return fail(res, "Failed to load overview");
      return overviewSchema.parse(await res.json());
    },
    async collaborators(): Promise<Collaborator[]> {
      const res = await client.api.lists.collaborators.$get();
      if (!res.ok) return fail(res, "Failed to load suggestions");
      return collaboratorsSchema.parse(await res.json()).collaborators;
    },
    async create(name: string): Promise<List> {
      const res = await client.api.lists.$post({ json: { name } });
      if (!res.ok) return fail(res, "Failed to create list");
      return listSchema.parse(await res.json());
    },
    async createWithTodos(input: CreateListWithTodosInput): Promise<List> {
      const res = await client.api.lists["with-todos"].$post({ json: input });
      if (!res.ok) return fail(res, "Failed to create list");
      return listSchema.parse(await res.json());
    },
    async rename(listId: string, name: string): Promise<void> {
      const res = await client.api.lists[":listId"].$patch({ param: { listId }, json: { name } });
      if (!res.ok) return fail(res, "Failed to rename list");
    },
    async remove(listId: string): Promise<void> {
      const res = await client.api.lists[":listId"].$delete({ param: { listId } });
      if (!res.ok) return fail(res, "Failed to delete list");
    },
    async merge(listId: string, input: MergeListsInput): Promise<MergeResult> {
      const res = await client.api.lists[":listId"].merge.$post({ param: { listId }, json: input });
      if (!res.ok) return fail(res, "Failed to merge lists");
      return mergeResultSchema.parse(await res.json());
    },
    async transfer(listId: string, input: TransferListInput): Promise<void> {
      const res = await client.api.lists[":listId"].transfer.$post({ param: { listId }, json: input });
      if (!res.ok) return fail(res, "Failed to transfer list");
    },
    async markSeen(listId: string): Promise<number> {
      const res = await client.api.lists[":listId"].seen.$post({ param: { listId } });
      if (!res.ok) return fail(res, "Failed to mark list as seen");
      return markSeenResultSchema.parse(await res.json()).lastSeenAt;
    },
  },

  members: {
    async list(listId: string): Promise<Member[]> {
      const res = await client.api.lists[":listId"].members.$get({ param: { listId } });
      if (!res.ok) return fail(res, "Failed to load members");
      return memberArraySchema.parse(await res.json());
    },
    async add(listId: string, email: string): Promise<Member> {
      const res = await client.api.lists[":listId"].members.$post({
        param: { listId },
        json: { email },
      });
      if (!res.ok) return fail(res, "Failed to add member");
      return memberSchema.parse(await res.json());
    },
    async remove(listId: string, userId: string): Promise<void> {
      const res = await client.api.lists[":listId"].members[":userId"].$delete({
        param: { listId, userId },
      });
      if (!res.ok) return fail(res, "Failed to remove member");
    },
  },

  todos: {
    async list(listId: string, signal?: AbortSignal): Promise<Todo[]> {
      const res = await client.api.lists[":listId"].todos.$get({ param: { listId } }, { init: { signal } });
      if (!res.ok) return fail(res, "Failed to load todos");
      return todoListSchema.parse(await res.json());
    },
    async create(listId: string, input: CreateTodoInput): Promise<Todo> {
      const res = await client.api.lists[":listId"].todos.$post({ param: { listId }, json: input });
      if (!res.ok) return fail(res, "Failed to create todo");
      return todoSchema.parse(await res.json());
    },
    async update(listId: string, todoId: string, patch: UpdateTodoInput): Promise<Todo> {
      const res = await client.api.lists[":listId"].todos[":todoId"].$patch({
        param: { listId, todoId },
        json: patch,
      });
      if (!res.ok) return fail(res, "Failed to update todo");
      return todoSchema.parse(await res.json());
    },
    async move(listId: string, todoId: string, toListId: string): Promise<Todo> {
      const res = await client.api.lists[":listId"].todos[":todoId"].move.$post({
        param: { listId, todoId },
        json: { toListId },
      });
      if (!res.ok) return fail(res, "Failed to move todo");
      return todoSchema.parse(await res.json());
    },
    async remove(listId: string, todoId: string): Promise<void> {
      const res = await client.api.lists[":listId"].todos[":todoId"].$delete({
        param: { listId, todoId },
      });
      if (!res.ok) return fail(res, "Failed to delete todo");
    },
    async clearCompleted(listId: string): Promise<void> {
      const res = await client.api.lists[":listId"].todos.$delete({ param: { listId } });
      if (!res.ok) return fail(res, "Failed to clear completed todos");
    },
  },
};
