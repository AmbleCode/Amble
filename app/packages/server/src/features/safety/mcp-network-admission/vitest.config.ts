import { defineConfig } from "vitest/config";
import path from "node:path";

/** Isolated local fixtures: deliberately no package dotenv setup or provider execution. */
export default defineConfig({
  resolve: {
    alias: {
      "@getpaseo/client/internal/daemon-client": path.resolve(
        import.meta.dirname,
        "../../../../../client/src/daemon-client.ts",
      ),
    },
  },
  test: {
    include: ["src/features/safety/mcp-network-admission/**/*.test.ts"],
    exclude: ["**/node_modules/**"],
    environment: "node",
    pool: "forks",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: { PASEO_SUPERVISED: "0", GIT_TERMINAL_PROMPT: "0" },
  },
});
