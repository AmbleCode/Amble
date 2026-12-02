import { defineConfig } from "vitest/config";

/**
 * The foundation protocol is the shared contract between the app, desktop, server and
 * CLI. Its tests are pure, so a coverage floor belongs here first. Generated AOT
 * validators are code output, not hand-maintained logic, so they are excluded.
 *
 * The floor is a ratchet at the measured baseline, not the operating manual's 90/85
 * target for contract logic. Raise it as tests are added; it exists so coverage cannot
 * drop without a failing check. Measured 2026-09-17: lines 85.3, statements 84.2,
 * functions 79.8, branches 66.6.
 */
export default defineConfig({
  test: {
    // Loading the full message schema for the canonical-validation families is slow on a cold worker.
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/generated/**"],
      reporter: ["text", "json-summary"],
      thresholds: { lines: 84, statements: 83, functions: 78, branches: 64 },
    },
  },
});
