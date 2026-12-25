import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "deploy-guard-"));
});
afterEach(() => rmSync(dir, { recursive: true }));

// Runs only the guard script, never the deploy.
const guard = () => spawnSync("sh", ["-c", scripts["deploy:guard"] ?? "true"], { cwd: dir, encoding: "utf8" });

it("lets a clean tree through and blocks a dirty one with a clear message", () => {
  execFileSync("git", ["init", "-q"], { cwd: dir });
  expect(guard().status).toBe(0);
  writeFileSync(join(dir, "new.txt"), "");
  const blocked = guard();
  expect(blocked.status).not.toBe(0);
  expect(blocked.stderr).toContain("uncommitted changes");
});

it("blocks when git itself fails", () => {
  expect(guard().status).not.toBe(0);
});

it("guards, checks, tests and builds before it migrates, and deploys last", () => {
  expect(scripts.deploy.split(" && ")).toEqual([
    "pnpm run deploy:guard",
    "pnpm run check",
    "pnpm test",
    "pnpm run build",
    "pnpm run db:migrate:remote",
    "wrangler deploy",
  ]);
});
