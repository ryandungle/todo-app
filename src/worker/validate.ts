import { zValidator } from "@hono/zod-validator";
import type { ZodType } from "zod";

/** Validates the JSON body. Failures answer 400 with the first issue in the same `{ error }` shape as every other route. */
export const validateJson = <T extends ZodType>(schema: T) =>
  zValidator("json", schema, (result, c) => {
    if (!result.success) return c.json({ error: result.error.issues[0]?.message ?? "Invalid request" }, 400);
  });
