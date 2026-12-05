import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 10000,
    include: [
      "src/features/agent-session/bots/connections/*.test.ts",
      "src/integrations/song-mcp/*.test.ts",
    ],
  },
});
