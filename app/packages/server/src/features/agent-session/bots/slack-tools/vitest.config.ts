import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 10000,
    include: [
      "src/features/agent-session/bots/slack-tools/*.test.ts",
      "src/features/agent-session/bots/workflows/*.test.ts",
      "src/features/chat-agents/slack-agent/execution-adapter.test.ts",
      "src/features/agent-session/bots/native-mcp/*.test.ts",
      "src/features/agent-session/bots/pages-host/*.test.ts",
      "src/features/agent-session/bots/pages/*.test.ts",
      "src/features/agent-session/bots/knowledge/*.test.ts",
      "src/features/agent-session/bots/knowledge-host/*.test.ts",
      "src/features/agent-session/bots/connections/*.test.ts",
      "src/features/agent-session/bots/connections-host/*.test.ts",
      "src/server/agent/providers/claude/song-mcp.test.ts",
    ],
  },
});
