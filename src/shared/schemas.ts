import { z } from "zod";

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

export const signUpSchema = signInSchema.extend({
  name: z.string().trim().min(1, "Name can't be empty").max(80, "Name is too long"),
});

export const authConfigSchema = z.object({
  google: z.boolean(),
  magicLink: z.boolean(),
  passwordReset: z.boolean(),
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
});

export const listArraySchema = z.array(listSchema);

export const createListSchema = z.object({ name: listNameSchema });
export const updateListSchema = z.object({ name: listNameSchema });

// Create a list together with its first todos in one request (used by the AI list generator).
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

export const generateListInputSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, "Describe the list you want")
    .max(300, "Keep the request to 300 characters or fewer"),
});

// A generated list as cleaned up by the server: the list itself plus the memories Claude says it applied.
export const generatedContentSchema = z.object({
  name: z.string().min(1).max(60),
  items: z.array(z.string().min(1).max(200)).min(1).max(30),
  applied: z.array(z.string().min(1).max(60)).max(8),
});

// POST /api/ai/generate-list response. `memory` counts what was fed to Claude as context.
export const generatedListSchema = generatedContentSchema.extend({
  generationId: z.string(),
  memory: z.object({ rules: z.number().int().min(0), episodes: z.number().int().min(0) }),
});

// Saves a reviewed generation as a real list. `proposedIndex` points at the generated item a row came
// from (null for items the user typed), which is how the server tells kept, renamed, removed and added apart.
export const finalizeGenerationSchema = z.object({
  name: listNameSchema,
  items: z
    .array(z.object({ title: todoTitleSchema, proposedIndex: z.number().int().min(0).nullable() }))
    .min(1, "Pick at least one item")
    .max(50, "No more than 50 items"),
});

// ----- AI list generator: habits memory ------------------------------------

export const aiRuleKindSchema = z.enum(["style", "preference", "topic", "avoid"]);

export const aiRuleSchema = z.object({
  kind: aiRuleKindSchema,
  topic: z.string().max(40).nullable(),
  text: z.string().min(1).max(120),
  // How many times a generation confirmed the rule.
  evidence: z.number().int().min(1),
});

export const aiProfileRulesSchema = z.object({ rules: z.array(aiRuleSchema).max(60) });

export const aiMemorySchema = z.object({
  rules: z.array(aiRuleSchema),
  instructions: z.string(),
  recent: z.array(
    z.object({
      id: z.string(),
      prompt: z.string(),
      proposedCount: z.number().int(),
      editCount: z.number().int(),
      createdAt: z.number(),
    }),
  ),
});

export const aiInstructionsSchema = z.object({
  instructions: z.string().trim().max(600, "Keep the instructions to 600 characters or fewer"),
});

export const memberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  role: memberRoleSchema,
});

export const memberArraySchema = z.array(memberSchema);

export const addMemberSchema = z.object({ email: emailSchema });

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
export type GenerateListInput = z.infer<typeof generateListInputSchema>;
export type GeneratedContent = z.infer<typeof generatedContentSchema>;
export type GeneratedList = z.infer<typeof generatedListSchema>;
export type FinalizeGenerationInput = z.infer<typeof finalizeGenerationSchema>;
export type AiRule = z.infer<typeof aiRuleSchema>;
export type AiProfileRules = z.infer<typeof aiProfileRulesSchema>;
export type AiMemory = z.infer<typeof aiMemorySchema>;
export type MergeListsInput = z.infer<typeof mergeListsSchema>;
export type MergeResult = z.infer<typeof mergeResultSchema>;
