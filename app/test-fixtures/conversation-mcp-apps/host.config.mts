export default {
  test: {
    include: [
      "src/server/agent/providers/codex/tool-call-mapper.test.ts",
      "src/server/agent/providers/codex/conversation-mcp.test.ts",
    ],
    environment: "node",
    pool: "forks",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
};
