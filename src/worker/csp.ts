import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

// Where browsers post violations of the report-only CSP in public/_headers. Open to anyone, so it only logs a few
// trimmed fields, stores nothing and answers 204 to everything.

const MAX_BODY_BYTES = 16 * 1024;
const MAX_REPORTS = 10;
const MAX_FIELD_LENGTH = 200;

// report-uri sends the first type, the Reporting API (report-to) the second.
const REPORT_TYPES = ["application/csp-report", "application/reports+json"];

/**
 * A blocked or source URL, safe to log: query strings and fragments can hold tokens. Keywords such as "inline" and
 * "eval" pass through, and other schemes (data:, blob:, extensions) keep only the scheme.
 */
function safeUrl(value: unknown, part: "origin" | "path"): string | undefined {
  if (typeof value !== "string") return undefined;
  if (/^[a-z-]{1,30}$/.test(value)) return value;
  const url = URL.parse(value);
  if (!url) return undefined;
  if (!url.host || !/^(https?|wss?):$/.test(url.protocol)) return url.protocol.slice(0, MAX_FIELD_LENGTH);
  return `${url.origin}${part === "path" ? url.pathname : ""}`.slice(0, MAX_FIELD_LENGTH);
}

function summarize(body: unknown) {
  if (typeof body !== "object" || body === null) return null;
  const report = body as Record<string, unknown>;
  // The two formats name the same fields differently.
  const directive = report.effectiveDirective ?? report["effective-directive"] ?? report["violated-directive"];
  if (typeof directive !== "string") return null;
  const line = report.lineNumber ?? report["line-number"];
  return {
    directive: /^[a-z-]{1,40}/.exec(directive)?.[0],
    blocked: safeUrl(report.blockedURL ?? report["blocked-uri"], "origin"),
    source: safeUrl(report.sourceFile ?? report["source-file"], "path"),
    line: Number.isSafeInteger(line) ? (line as number) : undefined,
  };
}

/** The violation bodies in either format: `{ "csp-report": {...} }`, or a list of `{ type, body }`. */
function violations(payload: unknown): unknown[] {
  if (Array.isArray(payload)) {
    return payload.filter((entry) => entry?.type === "csp-violation").map((entry) => entry.body);
  }
  return [(payload as Record<string, unknown> | null)?.["csp-report"]];
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const cspReport = new Hono().post(
  "/",
  bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.body(null, 204) }),
  async (c) => {
    const type = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (type && REPORT_TYPES.includes(type)) {
      // Decoded by hand: workerd warns when .text() or .json() reads application/csp-report.
      const payload = parseJson(new TextDecoder().decode(await c.req.arrayBuffer()));
      const summaries = violations(payload)
        .slice(0, MAX_REPORTS)
        .map(summarize)
        .filter((s) => s !== null);
      // One line per request, so a single request can't flood the log.
      if (summaries.length > 0) console.warn("[csp]", JSON.stringify(summaries));
    }
    return c.body(null, 204);
  },
);
