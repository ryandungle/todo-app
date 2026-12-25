import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Better Auth throws for ordinary error responses, redirects and failed queries, and catches them itself a
    // little later. workerd reports those as unhandled in the meantime, so skip errors that came through it; the
    // tests assert on the responses.
    onUnhandledError: (error) => error.name !== "APIError" && !error.stack?.includes("better-auth"),
    projects: [
      {
        // The real Worker in workerd, on an in-memory D1 with every migration applied.
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: "./wrangler.jsonc" },
            remoteBindings: false,
            miniflare: {
              // The plugin also loads .dev.vars; override every value there so tests never see real keys.
              bindings: {
                TEST_MIGRATIONS: await readD1Migrations("./migrations"),
                ENVIRONMENT: "development",
                BETTER_AUTH_URL: "http://localhost:5173",
                BETTER_AUTH_SECRET: crypto.randomUUID() + crypto.randomUUID(),
                GOOGLE_CLIENT_ID: "test-client",
                GOOGLE_CLIENT_SECRET: "test-secret",
                RESEND_API_KEY: "",
                MAIL_FROM: "",
                TURNSTILE_SITE_KEY: "",
                TURNSTILE_SECRET_KEY: "",
              },
            },
          })),
        ],
        test: { name: "worker", include: ["test/worker/*.test.ts"], setupFiles: ["test/worker/setup.ts"] },
      },
      // The client's cache rules. No DOM and no Worker, so plain Node.
      { test: { name: "client", include: ["test/client/*.test.ts"] } },
      // Runs the deploy guard against throwaway git repos, so it needs Node rather than workerd.
      { test: { name: "deploy", include: ["test/deploy.test.mjs"] } },
    ],
  },
});
