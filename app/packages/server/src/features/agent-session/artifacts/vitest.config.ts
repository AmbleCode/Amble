import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  root: path.resolve(__dirname, "../../../../../../../"),
  resolve: {
    alias: {
      "@getpaseo/protocol/artifacts": path.resolve(
        __dirname,
        "../../../../../protocol/src/artifacts.ts",
      ),
    },
  },
  test: {
    include: [
      "app/packages/server/src/features/agent-session/artifacts/*.test.ts",
      "app/packages/app/src/features/agent-session/artifacts/model.test.ts",
    ],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
