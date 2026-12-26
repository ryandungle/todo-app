import { z } from "zod";

// Zod otherwise tries `new Function` to speed up parsing, which the page's CSP reports as a violation on every load.
// This has to run before any schema is built.
z.config({ jitless: true });

export const todoTitleSchema = z
  .string()
  .trim()
  .min(1, "Title can't be empty")
  .max(200, "Title must be 200 characters or fewer");

export const actorSchema = z.object({ id: z.string(), name: z.string() });

export const todoSchema = z.object({
  id: z.string(),
  title: z.string(),
  completed: z.boolean(),
  createdAt: z.number(),
  createdBy: actorSchema.nullable(),
  completedBy: actorSchema.nullable(),
  completedAt: z.number().nullable(),
});

export type Actor = z.infer<typeof actorSchema>;

export const todoListSchema = z.array(todoSchema);

export const createTodoSchema = z.object({
  title: todoTitleSchema,
});

export const updateTodoSchema = z
  .object({
    title: todoTitleSchema.optional(),
    completed: z.boolean().optional(),
  })
  .refine((v) => v.title !== undefined || v.completed !== undefined, {
    message: "Provide at least one field to update",
  });

export const moveTodoSchema = z.object({ toListId: z.string().min(1) });

export const emailSchema = z.email("Enter a valid email address");
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be 128 characters or fewer");

export const signInSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const MAX_NAME_LENGTH = 80;

export const signUpSchema = signInSchema.extend({
  name: z.string().trim().min(1, "Name can't be empty").max(MAX_NAME_LENGTH, "Name is too long"),
});

export const authConfigSchema = z.object({
  google: z.boolean(),
  magicLink: z.boolean(),
  passwordReset: z.boolean(),
  passkey: z.boolean(),
  turnstileSiteKey: z.string().nullable(),
});

export const setPasswordSchema = z.object({ newPassword: passwordSchema });

export const newPasswordFormSchema = z
  .object({ newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, {
    message: "Passwords don't match",
    path: ["confirm"],
  });

export const changePasswordFormSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, {
    message: "Passwords don't match",
    path: ["confirm"],
  });

export type AuthConfig = z.infer<typeof authConfigSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;

export const listNameSchema = z
  .string()
  .trim()
  .min(1, "List name can't be empty")
  .max(60, "List name must be 60 characters or fewer");

export const memberRoleSchema = z.enum(["owner", "editor"]);

export const listSchema = z.object({
  id: z.string(),
  name: z.string(),
  ownerId: z.string(),
  role: memberRoleSchema,
  memberCount: z.number(),
  createdAt: z.number(),
  /** When the caller last opened this list (ms); null = never, so everything others added is new. */
  lastSeenAt: z.number().nullable(),
});

export const listArraySchema = z.array(listSchema);

export const markSeenResultSchema = z.object({ lastSeenAt: z.number() });

export const createListSchema = z.object({ name: listNameSchema });
export const updateListSchema = z.object({ name: listNameSchema });

// Create a list together with its first todos in one request (used by the `/with-todos` list creation route).
export const createListWithTodosSchema = z.object({
  name: listNameSchema,
  titles: z.array(todoTitleSchema).min(1, "Pick at least one item").max(50, "No more than 50 items"),
});

// Merge other lists the caller owns into one list, deduplicating titles. The sources are deleted.
export const mergeListsSchema = z.object({
  sourceListIds: z
    .array(z.string().min(1))
    .min(1, "Pick at least one list")
    .max(20, "No more than 20 lists at once")
    .refine((ids) => new Set(ids).size === ids.length, { message: "Each list can only be picked once" }),
});

export const mergeResultSchema = z.object({
  movedCount: z.number().int().min(0),
  removedDuplicates: z.number().int().min(0),
  deletedLists: z.array(z.string()),
});

export const memberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  role: memberRoleSchema,
});

export const memberArraySchema = z.array(memberSchema);

export const addMemberSchema = z.object({ email: emailSchema });

// Hand the list to an existing member; the caller stays on as an editor.
export const transferListSchema = z.object({ userId: z.string().min(1) });

// One row of the admin Users page. Timestamps are ms.
export const adminUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  role: z.string().nullable(),
  banned: z.boolean(),
  banReason: z.string().nullable(),
  banExpires: z.number().nullable(),
  createdAt: z.number(),
  listQuota: z.number(),
  ownedLists: z.number(),
  memberLists: z.number(),
  lastSeenAt: z.number().nullable(),
  signInMethods: z.object({
    google: z.boolean(),
    password: z.boolean(),
    passkeys: z.number(),
    magicLink: z.boolean(),
  }),
});
export const adminUserArraySchema = z.array(adminUserSchema);

export const setQuotaSchema = z.object({ listQuota: z.number().int().min(0).max(1000) });

export const collaboratorSchema = z.object({ id: z.string(), name: z.string(), email: z.string() });
export const collaboratorsSchema = z.object({ collaborators: z.array(collaboratorSchema) });

export const overviewTodoSchema = todoSchema.extend({ listId: z.string(), listName: z.string() });
export const overviewSchema = z.object({ todos: z.array(overviewTodoSchema) });

export const roomEventSchema = z.object({
  type: z.enum(["todos", "list", "members"]),
  listId: z.string(),
});

export type List = z.infer<typeof listSchema>;
export type MemberRole = z.infer<typeof memberRoleSchema>;
export type Member = z.infer<typeof memberSchema>;
export type Collaborator = z.infer<typeof collaboratorSchema>;
export type Collaborators = z.infer<typeof collaboratorsSchema>;
export type OverviewTodo = z.infer<typeof overviewTodoSchema>;
export type Overview = z.infer<typeof overviewSchema>;
export type RoomEvent = z.infer<typeof roomEventSchema>;

export type Todo = z.infer<typeof todoSchema>;
export type CreateTodoInput = z.infer<typeof createTodoSchema>;
export type UpdateTodoInput = z.infer<typeof updateTodoSchema>;
export type CreateListWithTodosInput = z.infer<typeof createListWithTodosSchema>;
export type MergeListsInput = z.infer<typeof mergeListsSchema>;
export type MergeResult = z.infer<typeof mergeResultSchema>;
export type TransferListInput = z.infer<typeof transferListSchema>;
export type AdminUser = z.infer<typeof adminUserSchema>;
export type SetQuotaInput = z.infer<typeof setQuotaSchema>;
