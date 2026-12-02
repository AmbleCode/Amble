import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
    include: [
      "src/server/session/slack-agent/*.test.ts",
      "src/server/authorization/slack-agent-permissions.test.ts",
    ],
  },
});
