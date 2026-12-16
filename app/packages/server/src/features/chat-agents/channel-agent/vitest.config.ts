import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    include: [
      "src/features/chat-agents/channel-agent/**/*.test.ts",
      "src/features/chat-agents/channel-rooms/**/*.test.ts",
      "src/integrations/chat-platforms/**/*.test.ts",
      "src/server/session/channel-agent/**/*.test.ts",
      "src/server/authorization/channel-agent-permissions.test.ts",
      "src/features/chat-agents/channel-agent-http/**/*.test.ts",
      "src/features/connections/integration-context/service.test.ts",
    ],
  },
});
