import { afterEach, expect, it, vi } from "vitest";
import { request } from "./helpers";

afterEach(() => vi.restoreAllMocks());

/** Posts a report and returns the status with the lines it logged. */
async function report(rawBody: string, type = "application/csp-report") {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const res = await request(null, "POST", "/csp-report", { rawBody, headers: { "Content-Type": type } });
  const lines = warn.mock.calls.map(([label, json]) => {
    expect(label).toBe("[csp]");
    return JSON.parse(json as string);
  });
  warn.mockRestore();
  return { status: res.status, lines };
}

const legacy = (fields: Record<string, unknown>) =>
  JSON.stringify({ "csp-report": { "effective-directive": "img-src", "blocked-uri": "inline", ...fields } });

it("logs a report-uri report", async () => {
  const body = legacy({
    "blocked-uri": "https://evil.example/a.png",
    "source-file": "https://app.example/x.js",
    "line-number": 3,
  });
  expect(await report(body)).toEqual({
    status: 204,
    lines: [[{ directive: "img-src", blocked: "https://evil.example", source: "https://app.example/x.js", line: 3 }]],
  });
});

it("logs a batch of Reporting API violations as one line, up to ten", async () => {
  const violation = { type: "csp-violation", body: { effectiveDirective: "script-src-elem", blockedURL: "inline" } };
  const batch = [{ type: "deprecation", body: { effectiveDirective: "x" } }, ...Array(12).fill(violation)];
  const res = await report(JSON.stringify(batch), "application/reports+json; charset=utf-8");
  expect(res.status).toBe(204);
  expect(res.lines).toEqual([Array(10).fill({ directive: "script-src-elem", blocked: "inline" })]);
});

it("never logs query strings, fragments or other parts of a URL that can hold a token", async () => {
  const res = await report(
    legacy({
      "blocked-uri": "https://user:secret@evil.example/reset/secret?token=secret",
      "source-file": "https://app.example/reset-password?token=secret#secret",
      "document-uri": "https://app.example/?token=secret",
    }),
  );
  expect(res.lines).toEqual([
    [{ directive: "img-src", blocked: "https://evil.example", source: "https://app.example/reset-password" }],
  ]);
  expect((await report(legacy({ "blocked-uri": "data:text/plain,secret" }))).lines).toEqual([
    [{ directive: "img-src", blocked: "data:" }],
  ]);
});

it.each([
  ["another content type", legacy({}), "application/json"],
  ["an oversized body", legacy({ padding: "x".repeat(20_000) }), "application/csp-report"],
  ["malformed JSON", "{nope", "application/csp-report"],
  ["an unexpected shape", "null", "application/reports+json"],
])("answers 204 and logs nothing for %s", async (_name, body, type) => {
  expect(await report(body, type)).toEqual({ status: 204, lines: [] });
});

it("sends HSTS for one week on API responses", async () => {
  const res = await request(null, "GET", "/config");
  expect(res.headers.get("strict-transport-security")).toBe("max-age=604800");
});
