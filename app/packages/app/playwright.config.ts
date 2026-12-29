// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: load generated SDK outputs natively in Playwright.
import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

// E2E_METRO_PORT is set dynamically by global-setup.ts after finding a free port
// This allows multiple test runs in parallel across different worktrees
const baseURL =
  process.env.E2E_BASE_URL ?? `http://localhost:${process.env.E2E_METRO_PORT ?? "8081"}`;
const relayDeploymentSpec = "**/relay-deployment-reconnect.real.spec.ts";

// Test daemons load no add-ons that ship with the app, as the server's test daemons do: each new
// browser would otherwise be asked to allow them before it could click anything.
process.env.PASEO_BUNDLED_ADDONS ??= "0";

function videoMode(): "on" | "on-first-retry" | "retain-on-failure" {
  if (process.env.E2E_RECORD_VIDEO === "1") return "on";
  if (process.env.CI) return "on-first-retry";
  return "retain-on-failure";
}

export default defineConfig({
  // Load the generated SDK through its native ESM entry, as the daemon does.
  // Playwright still transforms source, fixtures and every test normally.
  build: {
    external: ["client", "protocol", "relay", "plugin", "highlight"].map(
      (name) => `${resolve(__dirname, "..", name, "dist").replaceAll("\\", "/")}/**/*.js`,
    ),
  },
  testDir: "./e2e/browser",
  globalSetup: "./e2e/support/global-setup.ts",
  // A hosted runner shares four cores between two workers, their daemons and the dev bundler, which
  // compiles and runs each lazy chunk; a Settings page alone can take over ten seconds to fill.
  timeout: process.env.CI ? 120_000 : 60_000,
  expect: {
    timeout: process.env.CI ? 30_000 : 10_000,
  },
  // Files run concurrently, while each worker owns its daemon state. Keeping a
  // spec on one worker avoids repeating its file-level setup across daemons.
  fullyParallel: false,
  workers: Number(process.env.E2E_WORKERS ?? (process.env.CI ? "2" : "1")),
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: process.env.CI ? "on-first-retry" : "retain-on-failure",
    screenshot: "only-on-failure",
    video: videoMode(),
  },
  projects: [
    {
      name: "browser",
      testIgnore: ["**/*.real.spec.ts"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "real-provider",
      testMatch: ["**/*.real.spec.ts"],
      testIgnore: [relayDeploymentSpec],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "relay-deployment",
      testMatch: [relayDeploymentSpec],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Note: Metro is started by global-setup.ts on a dynamic port to allow parallel test runs
});
