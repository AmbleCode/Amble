import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
/** Focused fixtures must not load repository dotenv files or provider credentials. */
export default defineConfig({
  resolve: {
    alias: {
      "@server": path.join(root, "src"),
      "@getpaseo/protocol/slack-agent": path.resolve(root, "../../protocol/src/slack-agent.ts"),
    },
  },
  test: {
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 10000,
    include: [
      "src/features/chat-agents/slack-agent/*.test.ts",
      "src/integrations/slack/host-transport.test.ts",
      "src/server/agent/providers/claude/agent.test.ts",
      "src/server/agent/agent-manager.test.ts",
      "src/server/agent/agent-storage.test.ts",
    ],
  },
});
