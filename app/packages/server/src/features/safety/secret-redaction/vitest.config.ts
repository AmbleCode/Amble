import { defineConfig } from "vitest/config";

/** Pure-function fixtures: deliberately no package dotenv setup. */
export default defineConfig({
  test: {
    include: ["src/features/safety/secret-redaction/**/*.test.ts"],
    exclude: ["**/node_modules/**"],
    environment: "node",
    pool: "forks",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
