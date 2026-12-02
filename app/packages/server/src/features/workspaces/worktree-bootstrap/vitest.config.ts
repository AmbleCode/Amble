import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/features/workspaces/worktree-bootstrap/*.test.ts"],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
