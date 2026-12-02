import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@getpaseo/protocol/workspace-environments": fileURLToPath(
        new URL("../../../../../protocol/src/workspace-environments.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["src/features/workspaces/workspace-environments/*.test.ts"],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 20000,
  },
});
