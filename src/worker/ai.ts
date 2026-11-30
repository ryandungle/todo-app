import Anthropic from "@anthropic-ai/sdk";
import { zValidator } from "@hono/zod-validator";
import { and, asc, desc, eq, exists, gt, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  aiInstructionsSchema,
  aiProfileRulesSchema,
  aiRuleKindSchema,
  aiRuleSchema,
  finalizeGenerationSchema,
  generatedContentSchema,
  generateListInputSchema,
  type AiMemory,
  type AiProfileRules,
  type AiRule,
  type FinalizeGenerationInput,
  type GeneratedContent,
  type GeneratedList,
} from "../shared/schemas";
import type { Bindings, Db } from "./auth";
import { newListWithTodos } from "./lists";
import { requireSession, type Env } from "./middleware";
import { aiGeneration, aiProfile, todos } from "./schema";

// Default model; the AI_MODEL var (wrangler.jsonc vars, .dev.vars) overrides it.
const DEFAULT_MODEL = "claude-haiku-5-5";

// Habits memory: how much history is replayed to Claude, and how long an unsaved generation is kept.
const MAX_EPISODES = 12;
const MAX_LATER_ADDITIONS = 10;
const MAX_RECENT = 10;
const UNFINALIZED_TTL_MS = 24 * 60 * 60 * 1000;

// Stable text (no timestamps, nothing per user) so the request prefix is identical on every call.
// The user's memory travels in the user message instead.
const SYSTEM_PROMPT = [
  "You are generating a practical checklist for a personal todo app.",
  "Return a short list name (max 40 characters, Title Case, no quotes) and 3 to 25 concise items.",
  "Each item is at most 80 characters, with no numbering, no duplicates and no explanations.",
  "For shopping requests, list the ingredients or supplies needed, in the quantity needed.",
  "For task requests, list actionable steps.",
  "Use the user's language.",
  "The user message may start with a <memory> block that describes how this user builds lists: standing instructions, a habit profile (rules, each with an evidence count = how many times the user confirmed it) and earlier generations (what the user kept, removed, added, renamed and later added by hand). The new request follows the block.",
  "Apply the standing instructions and the habit profile. Prefer rules with higher evidence.",
  "When the new request is similar to an earlier one, carry forward what the user added, use what they substituted, and leave out what they removed unless it is essential.",
  "Never mention the memory inside the list name or the item text.",
  'Also return "applied": up to 8 short phrases (max 60 characters each) naming the memories you applied, such as "no cilantro". Return an empty array when there is no memory block or you applied nothing from it.',
].join("\n");

const PROFILE_SYSTEM_PROMPT = [
  "You maintain a compact profile of how one user builds lists.",
  "The input has the current rules as JSON, the user's standing instructions, and one episode: the request, the items that were proposed, what the user kept, removed, added and renamed, and the memories the generator said it applied.",
  'Return the full replacement set of rules as {"rules": [...]}. Each rule has a kind, a topic, a short text and an evidence count.',
  "Kinds: style = how lists are written or sized; preference = a general like; topic = a preference tied to one topic; avoid = something the user removes or never wants.",
  "Increase evidence by 1 for every rule this episode confirms. Add new candidate rules with evidence 1. Drop rules this episode contradicts. Merge duplicates and keep the higher evidence.",
  'Key topic rules by a short lowercase topic word such as "curry". Use an empty topic for rules that are not tied to a topic.',
  "Create style rules only from patterns that repeat across this episode and the current rules.",
  "Treat the standing instructions as context only and never copy them into rules.",
  "Never return more than 60 rules. Keep every text under 120 characters. Never store personal data beyond list-building habits.",
].join("\n");

// Structured output: the API constrains the reply to this shape. Length limits aren't supported
// in the schema, so they're enforced in `toGeneratedContent` instead.
const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    items: { type: "array", items: { type: "string" } },
    applied: { type: "array", items: { type: "string" } },
  },
  required: ["name", "items", "applied"],
  additionalProperties: false,
};

const PROFILE_SCHEMA = {
  type: "object",
  properties: {
    rules: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: aiRuleKindSchema.options },
          topic: { type: "string" },
          text: { type: "string" },
          evidence: { type: "integer" },
        },
        required: ["kind", "topic", "text", "evidence"],
        additionalProperties: false,
      },
    },
  },
  required: ["rules"],
  additionalProperties: false,
};

const modelOutputSchema = z.object({
  name: z.string(),
  items: z.array(z.string()),
  applied: z.array(z.string()).default([]),
});

// Lenient on purpose: lengths and casing are fixed up in `toProfileRules`, then `aiProfileRulesSchema` has the last word.
const modelRulesSchema = z.object({
  rules: z.array(
    z.object({ kind: z.string(), topic: z.string().nullish(), text: z.string(), evidence: z.number() }),
  ),
});

const stringsSchema = z.array(z.string());
const renamedSchema = z.array(z.object({ from: z.string(), to: z.string() }));
const storedRulesSchema = z.array(aiRuleSchema);

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** A JSON column -> its value, or `fallback` when the stored text is not what the schema expects. */
const decode = <T>(schema: z.ZodType<T>, json: string, fallback: T): T => {
  const parsed = schema.safeParse(parseJson(json));
  return parsed.success ? parsed.data : fallback;
};

const tidy = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max).trimEnd();

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

const unique = (items: readonly string[]) =>
  items.filter((item, i) => items.findIndex((other) => other.toLowerCase() === item.toLowerCase()) === i);

const textOf = (message: Anthropic.Message) => message.content.filter((block) => block.type === "text").at(-1)?.text;

/** The model's reply -> a trimmed, de-duplicated, clamped list, or null when the reply is unusable. */
function toGeneratedContent(text: string, prompt: string, usedMemory: boolean): GeneratedContent | null {
  const raw = modelOutputSchema.safeParse(parseJson(text));
  if (!raw.success) return null;

  const items = unique(raw.data.items.map((item) => tidy(item, 200)).filter((item) => item !== "")).slice(0, 30);
  const name = tidy(raw.data.name, 60) || tidy(prompt, 60);
  // With no memory in the request there is nothing to have applied, so any claim is ignored.
  const applied = usedMemory
    ? unique(raw.data.applied.map((phrase) => tidy(phrase, 60)).filter((phrase) => phrase !== "")).slice(0, 8)
    : [];

  const content = generatedContentSchema.safeParse({ name, items, applied });
  return content.success ? content.data : null;
}

/** The profile model's reply -> validated rules (highest evidence first), or null when the reply is unusable. */
function toProfileRules(text: string): AiProfileRules | null {
  const raw = modelRulesSchema.safeParse(parseJson(text));
  if (!raw.success) return null;

  const rules = raw.data.rules.flatMap((rule) => {
    const kind = aiRuleKindSchema.safeParse(rule.kind.trim().toLowerCase());
    const body = tidy(rule.text, 120);
    if (!kind.success || body === "") return [];
    return [
      {
        kind: kind.data,
        topic: tidy(rule.topic ?? "", 40).toLowerCase() || null,
        text: body,
        evidence: Math.max(1, Math.round(rule.evidence)),
      },
    ];
  });
  const parsed = aiProfileRulesSchema.safeParse({
    rules: [...rules].sort((a, b) => b.evidence - a.evidence).slice(0, 60),
  });
  return parsed.success ? parsed.data : null;
}

/** Most specific SDK error first. */
function describeFailure(err: unknown) {
  if (err instanceof Anthropic.AuthenticationError) {
    return { status: 503, error: "AI generation is not configured correctly" } as const;
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { status: 429, error: "AI is busy right now. Try again in a minute." } as const;
  }
  if (err instanceof Anthropic.APIError) {
    return { status: 502, error: "AI generation failed. Try again." } as const;
  }
  return { status: 500, error: "Something went wrong generating the list" } as const;
}

// ---------------------------------------------------------------------------
// Memory: what the user changed in earlier generations, and the rules distilled from it
// ---------------------------------------------------------------------------

type Rename = { from: string; to: string };

/** What the user did to a proposal. `kept` are the proposed items left unchanged, in final list order. */
type Edits = { kept: string[]; removed: string[]; added: string[]; renamed: Rename[] };

type Episode = Edits & { prompt: string; proposedCount: number; applied: string[]; later: string[] };

/** `updatedAt` is the version of the stored row this was read from (null = the user has no profile row yet). */
type Profile = { rules: AiRule[]; instructions: string; updatedAt: number | null };

type GenerationRow = typeof aiGeneration.$inferSelect;

type Submitted = FinalizeGenerationInput["items"][number];

/** What the profile update is told about a finalized generation. `generationId` is the row it was learned from. */
type ProfileEpisode = Edits & { generationId: string; prompt: string; proposed: string[]; applied: string[] };

/** A title as compared when deciding whether the user changed it: whitespace collapsed, case ignored. */
const comparable = (title: string) => tidy(title, Infinity).toLowerCase();

/** Sorts a reviewed list against the proposal it came from. Rows that cite a missing or already-used index count as typed in. */
function diffProposal(proposed: readonly string[], submitted: readonly Submitted[]): Edits {
  const rows = submitted.map(({ title, proposedIndex }, i) => ({
    title,
    index:
      proposedIndex !== null &&
      proposedIndex < proposed.length &&
      submitted.findIndex((other) => other.proposedIndex === proposedIndex) === i
        ? proposedIndex
        : null,
  }));
  const used = new Set(rows.flatMap(({ index }) => (index === null ? [] : [index])));

  // Case and spacing alone are not a change: "milk" for "Milk", "Garlic,  1 head" for "Garlic, 1 head".
  const unchanged = (index: number, title: string) => comparable(proposed[index]) === comparable(title);

  return {
    kept: rows.flatMap(({ title, index }) => (index !== null && unchanged(index, title) ? [proposed[index]] : [])),
    renamed: rows.flatMap(({ title, index }) =>
      index !== null && !unchanged(index, title) ? [{ from: proposed[index], to: title }] : [],
    ),
    added: rows.filter(({ index }) => index === null).map(({ title }) => title),
    removed: proposed.filter((_, i) => !used.has(i)),
  };
}

const editCountOf = ({ removed, added, renamed }: Edits) => removed.length + added.length + renamed.length;

/**
 * User-written text, made safe to embed in the memory block: one line, no angle brackets (so it can neither close
 * the <memory> block nor open a tag of its own), cut to `max` characters.
 */
const plain = (text: string, max: number) => clip(tidy(text.replace(/[<>]/g, ""), Infinity), max);

// Titles often contain commas ("Chicken thighs, 500 g"); quote those so a comma-separated list stays readable.
const quoteTitle = (title: string) => {
  const text = plain(title, 50);
  return text.includes(",") ? JSON.stringify(text) : text;
};
const listTitles = (titles: readonly string[], max: number) =>
  titles.slice(0, max).map(quoteTitle).join(", ") + (titles.length > max ? `, … (+${titles.length - max} more)` : "");

const describeRule = (rule: AiRule) =>
  `- [${rule.topic ? `${rule.kind}/${rule.topic}` : rule.kind}] ${rule.text} (evidence ${rule.evidence})`;

function describeEpisode(episode: Episode, position: number) {
  const changes = [
    ...(episode.kept.length > 0 ? [`Kept: ${listTitles(episode.kept, 15)}`] : []),
    ...(episode.removed.length > 0 ? [`Removed: ${listTitles(episode.removed, 12)}`] : []),
    ...(episode.added.length > 0 ? [`Added: ${listTitles(episode.added, 12)}`] : []),
    ...(episode.renamed.length > 0
      ? [`Renamed: ${episode.renamed.slice(0, 8).map((r) => `${quoteTitle(r.from)} → ${quoteTitle(r.to)}`).join(", ")}`]
      : []),
    ...(episode.later.length > 0
      ? [`Later added to the list: ${listTitles(episode.later, MAX_LATER_ADDITIONS)}`]
      : []),
  ];
  return [
    `${position}. Request: ${plain(episode.prompt, 160)}`,
    `   Proposed ${episode.proposedCount} items. ${changes.join("; ")}`.trimEnd(),
  ].join("\n");
}

/** The MEMORY block that precedes the request in the user message; empty when there is nothing to remember. */
function buildMemoryBlock(profile: Profile, episodes: readonly Episode[]): string {
  const instructions = plain(profile.instructions, 600);
  const sections = [
    ...(instructions ? [`Standing instructions from the user: ${instructions}`] : []),
    ...(profile.rules.length > 0
      ? [
          [
            "Habit profile (evidence = times confirmed):",
            ...[...profile.rules].sort((a, b) => b.evidence - a.evidence).map(describeRule),
          ].join("\n"),
        ]
      : []),
    ...(episodes.length > 0
      ? [
          [
            "Earlier generations, newest first:",
            ...episodes.map((episode, i) => describeEpisode(episode, i + 1)),
          ].join("\n"),
        ]
      : []),
  ];
  return sections.length > 0 ? `<memory>\n${sections.join("\n\n")}\n</memory>` : "";
}

const profileInput = (profile: Profile, episode: ProfileEpisode) =>
  [
    `Current rules (JSON): ${JSON.stringify(profile.rules)}`,
    `Standing instructions (context only, never copy them into rules): ${profile.instructions || "(none)"}`,
    "This episode:",
    `Request: ${episode.prompt}`,
    `Proposed, in order: ${JSON.stringify(episode.proposed)}`,
    `Kept unchanged: ${JSON.stringify(episode.kept)}`,
    `Removed by the user: ${JSON.stringify(episode.removed)}`,
    `Added by the user: ${JSON.stringify(episode.added)}`,
    `Renamed by the user: ${JSON.stringify(episode.renamed)}`,
    `Memories the generator said it applied: ${JSON.stringify(episode.applied)}`,
  ].join("\n");

async function loadProfile(db: Db, userId: string): Promise<Profile> {
  const [row] = await db.select().from(aiProfile).where(eq(aiProfile.userId, userId)).limit(1);
  return {
    rules: decode(storedRulesSchema, row?.rules ?? "[]", []),
    instructions: row?.instructions ?? "",
    updatedAt: row?.updatedAt ?? null,
  };
}

/** The user's newest finalized generations, newest first. */
const loadFinalized = (db: Db, userId: string, limit: number) =>
  db
    .select()
    .from(aiGeneration)
    .where(and(eq(aiGeneration.userId, userId), isNotNull(aiGeneration.finalizedAt)))
    .orderBy(desc(aiGeneration.createdAt))
    .limit(limit);

/**
 * Todos the user added by hand to each generation's list after it was saved (oldest first, titles only).
 * "After" is measured from `finalized_at`, which is the list's creation time, so the generated todos themselves never count.
 */
async function loadLaterAdditions(db: Db, userId: string, rows: readonly GenerationRow[]) {
  const withLists = rows.flatMap((row) =>
    row.listId !== null && row.finalizedAt !== null ? [{ id: row.id, listId: row.listId, since: row.finalizedAt }] : [],
  );
  const [first, ...rest] = withLists.map(({ listId, since }) =>
    db
      .select({ title: todos.title })
      .from(todos)
      .where(and(eq(todos.listId, listId), eq(todos.createdBy, userId), gt(todos.createdAt, since)))
      .orderBy(asc(todos.createdAt))
      .limit(MAX_LATER_ADDITIONS),
  );
  if (!first) return new Map<string, string[]>();

  const results = await db.batch([first, ...rest]);
  return new Map(withLists.map(({ id }, i) => [id, results[i].map(({ title }) => title)] as const));
}

const toEpisode = (row: GenerationRow, later: string[]): Episode => ({
  prompt: row.prompt,
  proposedCount: row.proposedCount,
  kept: decode(stringsSchema, row.kept, []),
  removed: decode(stringsSchema, row.removed, []),
  added: decode(stringsSchema, row.added, []),
  renamed: decode(renamedSchema, row.renamed, []),
  applied: decode(stringsSchema, row.applied, []),
  later,
});

async function loadMemory(db: Db, userId: string) {
  const [profile, rows] = await Promise.all([loadProfile(db, userId), loadFinalized(db, userId, MAX_EPISODES)]);
  const later = await loadLaterAdditions(db, userId, rows);
  return { profile, episodes: rows.map((row) => toEpisode(row, later.get(row.id) ?? [])) };
}

/**
 * Stores the rules learned from one finalized generation, but only if nothing changed since the update started:
 * - the generation still exists (Clear deletes it together with the profile), so cleared memory is never brought back;
 * - the profile is still the version that was read (`readAt`; null = there was none), so two updates that started
 *   from the same old profile can't overwrite each other.
 * Check and write are one statement, so nothing can slip in between. Resolves to whether the rules were written.
 */
async function saveRules(
  db: Db,
  userId: string,
  generationId: string,
  rules: readonly AiRule[],
  readAt: number | null,
): Promise<boolean> {
  const json = JSON.stringify(rules);
  // Always newer than the version that was read, even if the clock has not ticked since.
  const now = Math.max(Date.now(), (readAt ?? 0) + 1);
  const generation = and(eq(aiGeneration.id, generationId), eq(aiGeneration.userId, userId));

  const written =
    readAt === null
      ? await db
          .insert(aiProfile)
          .select((qb) =>
            qb
              .select({
                userId: sql<string>`${userId}`.as("user_id"),
                rules: sql<string>`${json}`.as("rules"),
                instructions: sql<string>`''`.as("instructions"),
                updatedAt: sql<number>`${now}`.as("updated_at"),
              })
              .from(aiGeneration)
              .where(generation),
          )
          .onConflictDoNothing({ target: aiProfile.userId })
          .returning({ userId: aiProfile.userId })
      : await db
          .update(aiProfile)
          .set({ rules: json, updatedAt: now })
          .where(
            and(
              eq(aiProfile.userId, userId),
              eq(aiProfile.updatedAt, readAt),
              exists(db.select({ one: sql`1` }).from(aiGeneration).where(generation)),
            ),
          )
          .returning({ userId: aiProfile.userId });
  return written.length > 0;
}

// An upsert that writes only its own column on conflict, so saving instructions never undoes the learned rules.
function saveInstructions(db: Db, userId: string, instructions: string) {
  const now = Date.now();
  return db
    .insert(aiProfile)
    .values({ userId, rules: "[]", instructions, updatedAt: now })
    .onConflictDoUpdate({ target: aiProfile.userId, set: { instructions, updatedAt: now } });
}

/**
 * Folds one finalized episode into the user's rules with a single Claude call. Runs in `waitUntil` after the
 * list is saved, so it must never throw: any failure is logged and the previous profile stays as it was.
 */
async function updateProfile(env: Bindings, db: Db, userId: string, episode: ProfileEpisode): Promise<void> {
  try {
    if (!env.ANTHROPIC_API_KEY) return;
    const profile = await loadProfile(db, userId);
    // waitUntil work is cut off about 30 s after the response, so: short timeout and no retry.
    const client = new Anthropic({
      apiKey: env.ANTHROPIC_API_KEY,
      baseURL: env.ANTHROPIC_BASE_URL,
      timeout: 25_000,
      maxRetries: 0,
    });
    const message = await client.messages.create({
      model: env.AI_MODEL ?? DEFAULT_MODEL,
      max_tokens: 8000,
      system: PROFILE_SYSTEM_PROMPT,
      messages: [{ role: "user", content: profileInput(profile, episode) }],
      output_config: { effort: "low", format: { type: "json_schema", schema: PROFILE_SCHEMA } },
    });

    if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
      console.error("[ai] profile update stopped:", message.stop_reason);
      return;
    }
    const text = textOf(message);
    const next = text ? toProfileRules(text) : null;
    if (!next) {
      console.error("[ai] profile update: unusable answer");
      return;
    }
    // Forgetting everything is what Clear is for; an empty answer next to existing rules is most likely a bad reply.
    if (next.rules.length === 0 && profile.rules.length > 0) {
      console.error("[ai] profile update: empty rule set ignored");
      return;
    }
    const saved = await saveRules(db, userId, episode.generationId, next.rules, profile.updatedAt);
    console.log(
      saved
        ? `[ai] profile updated: ${next.rules.length} rules`
        : "[ai] profile update skipped: memory was cleared or a newer profile was saved meanwhile",
    );
  } catch (err) {
    const { status } = describeFailure(err);
    console.error(`[ai] profile update failed (${status}):`, err instanceof Error ? err.message : err);
  }
}

export const ai = new Hono<Env>()
  .use("*", requireSession)
  // Claude proposes a list, informed by the user's memory. The proposal is stored as an unfinalized generation;
  // the client previews and edits it, then saves it through /generations/:id/finalize.
  .post("/generate-list", zValidator("json", generateListInputSchema), async (c) => {
    const apiKey = c.env.ANTHROPIC_API_KEY;
    if (!apiKey) return c.json({ error: "AI generation is not configured" }, 503);
    const { prompt } = c.req.valid("json");
    const db = c.get("db");
    const userId = c.get("session").user.id;

    try {
      // Generations that were never saved are only useful for a day.
      await db
        .delete(aiGeneration)
        .where(
          and(
            eq(aiGeneration.userId, userId),
            isNull(aiGeneration.finalizedAt),
            lt(aiGeneration.createdAt, Date.now() - UNFINALIZED_TTL_MS),
          ),
        );

      const { profile, episodes } = await loadMemory(db, userId);
      const memoryBlock = buildMemoryBlock(profile, episodes);

      const client = new Anthropic({
        apiKey,
        baseURL: c.env.ANTHROPIC_BASE_URL,
        timeout: 60_000,
        maxRetries: 1,
      });
      // Haiku 5.5 has no server-side refusal fallback; refusals surface as stop_reason "refusal" below.
      const message = await client.messages.create({
        model: c.env.AI_MODEL ?? DEFAULT_MODEL,
        max_tokens: 8000,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: memoryBlock ? `${memoryBlock}\n\nNew request: ${prompt}` : prompt }],
        output_config: { effort: "low", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
      });

      if (message.stop_reason === "refusal") {
        return c.json({ error: "Claude couldn't help with that request. Try rephrasing it." }, 422);
      }
      if (message.stop_reason === "max_tokens") {
        return c.json({ error: "The answer was cut off. Try a shorter request." }, 502);
      }

      const text = textOf(message);
      const content = text ? toGeneratedContent(text, prompt, memoryBlock !== "") : null;
      if (!content) return c.json({ error: "Claude returned an unusable answer. Try again." }, 502);

      const generationId = crypto.randomUUID();
      await db.insert(aiGeneration).values({
        id: generationId,
        userId,
        prompt,
        proposed: JSON.stringify(content.items),
        applied: JSON.stringify(content.applied),
        proposedCount: content.items.length,
        createdAt: Date.now(),
      });

      return c.json({
        generationId,
        ...content,
        memory: { rules: profile.rules.length, episodes: episodes.length },
      } satisfies GeneratedList);
    } catch (err) {
      console.error("[ai] generate-list failed:", err instanceof Error ? err.message : err);
      const { status, error } = describeFailure(err);
      return c.json({ error }, status);
    }
  })
  // Saves the reviewed list, records what the user changed from the proposal, then refreshes the habit profile.
  .post("/generations/:id/finalize", zValidator("json", finalizeGenerationSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;
    const id = c.req.param("id");
    const { name, items } = c.req.valid("json");

    // The list's creation time doubles as `finalized_at`: todos added by hand later are exactly the ones newer than it.
    const { created, statements } = newListWithTodos(db, userId, name, items.map((item) => item.title));

    // Claim the generation before creating anything. Only one request can move it from unfinalized to finalized,
    // so a double click or a retry can't save the same generation as two lists.
    const [row] = await db
      .update(aiGeneration)
      .set({ finalizedAt: created.createdAt })
      .where(and(eq(aiGeneration.id, id), eq(aiGeneration.userId, userId), isNull(aiGeneration.finalizedAt)))
      .returning();
    if (!row) {
      const [existing] = await db
        .select({ id: aiGeneration.id })
        .from(aiGeneration)
        .where(and(eq(aiGeneration.id, id), eq(aiGeneration.userId, userId)))
        .limit(1);
      return existing
        ? c.json({ error: "This list was already saved." }, 409)
        : c.json({ error: "That generation expired. Generate the list again." }, 404);
    }

    const proposed = decode(stringsSchema, row.proposed, []);
    const edits = diffProposal(proposed, items);

    try {
      // One batch, so the list and its memory record either both exist or neither does.
      await db.batch([
        ...statements,
        db
          .update(aiGeneration)
          .set({
            kept: JSON.stringify(edits.kept),
            removed: JSON.stringify(edits.removed),
            added: JSON.stringify(edits.added),
            renamed: JSON.stringify(edits.renamed),
            editCount: editCountOf(edits),
            listId: created.id,
          })
          .where(and(eq(aiGeneration.id, id), eq(aiGeneration.userId, userId))),
      ]);
    } catch (err) {
      console.error("[ai] finalize failed:", err instanceof Error ? err.message : err);
      // Give the claim back so the user can press Add again.
      await db
        .update(aiGeneration)
        .set({ finalizedAt: null })
        .where(and(eq(aiGeneration.id, id), eq(aiGeneration.userId, userId)))
        .catch(() => console.error("[ai] finalize: could not release the claim"));
      return c.json({ error: "Couldn't save the list. Try again." }, 500);
    }

    c.executionCtx.waitUntil(
      updateProfile(c.env, db, userId, {
        ...edits,
        generationId: id,
        prompt: row.prompt,
        proposed,
        applied: decode(stringsSchema, row.applied, []),
      }),
    );
    return c.json(created, 201);
  })
  .get("/memory", async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;
    const [profile, rows] = await Promise.all([loadProfile(db, userId), loadFinalized(db, userId, MAX_RECENT)]);
    return c.json({
      rules: profile.rules,
      instructions: profile.instructions,
      recent: rows.map(({ id, prompt, proposedCount, editCount, createdAt }) => ({
        id,
        prompt,
        proposedCount,
        editCount,
        createdAt,
      })),
    } satisfies AiMemory);
  })
  .put("/memory/instructions", zValidator("json", aiInstructionsSchema), async (c) => {
    const { instructions } = c.req.valid("json");
    await saveInstructions(c.get("db"), c.get("session").user.id, instructions);
    return c.json({ ok: true });
  })
  // Forgets everything: the recorded generations, the learned rules and the standing instructions.
  .delete("/memory", async (c) => {
    const db = c.get("db");
    const userId = c.get("session").user.id;
    await db.batch([
      db.delete(aiGeneration).where(eq(aiGeneration.userId, userId)),
      db.delete(aiProfile).where(eq(aiProfile.userId, userId)),
    ]);
    return c.body(null, 204);
  });
