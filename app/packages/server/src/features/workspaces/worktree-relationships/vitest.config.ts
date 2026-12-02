import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@getpaseo/protocol/worktree-relationships": path.resolve(
        __dirname,
        "../../../../../protocol/src/worktree-relationships.ts",
      ),
    },
  },
  test: {
    // Rooted at the repo, like the other feature configs.
    root: path.resolve(__dirname, "../../../../../../.."),
    include: ["app/packages/server/src/features/workspaces/worktree-relationships/*.test.ts"],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
