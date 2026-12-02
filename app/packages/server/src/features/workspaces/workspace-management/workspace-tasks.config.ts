import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../vitest.config.js";

// Source-bound integration checks may run before the centrally owned protocol producer.
export default defineConfig({
  ...base,
  resolve: {
    ...base.resolve,
    alias: [
      {
        find: /^@getpaseo\/protocol\/(.+)$/,
        replacement: path.resolve(__dirname, "../../../../../protocol/src/$1.ts"),
      },
      { find: "@server", replacement: path.resolve(__dirname, "../../..") },
    ],
  },
  test: {
    ...base.test,
    include: [
      "src/features/workspaces/workspace-management/board-session.test.ts",
      "src/features/workspaces/workspace-management/session.test.ts",
    ],
    maxWorkers: 1,
    fileParallelism: false,
  },
});
