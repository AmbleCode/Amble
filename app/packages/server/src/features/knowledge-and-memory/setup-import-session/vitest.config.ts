import { defineConfig } from "vitest/config";

/** This fixture uses synthetic host state and fake agent clients, without dotenv/provider accounts. */
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
    env: { PASEO_SUPERVISED: "0", GIT_TERMINAL_PROMPT: "0" },
    include: ["src/features/knowledge-and-memory/setup-import-session/wire.test.ts"],
  },
});
