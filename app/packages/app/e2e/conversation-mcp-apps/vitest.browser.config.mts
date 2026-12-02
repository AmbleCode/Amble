import path from "node:path";
import base from "../mcp-apps/vitest.browser.config.mts";
import {
  startConversationMcpFixture,
  stopConversationMcpFixture,
  inspectConversationMcp,
  conversationMcpMethods,
} from "../../../../test-fixtures/conversation-mcp-apps/commands";

const mcpProject = base.test?.projects?.[0];
if (!mcpProject || typeof mcpProject !== "object" || !("test" in mcpProject) || !mcpProject.test) {
  throw new Error("CONVERSATION_MCP_BROWSER_CONFIG_REQUIRED");
}
const mcpTest = mcpProject.test;
const mcpBrowser = mcpTest.browser;
if (!mcpBrowser) {
  throw new Error("CONVERSATION_MCP_BROWSER_CONFIG_REQUIRED");
}

export default {
  ...base,
  cacheDir: path.resolve(
    import.meta.dirname,
    "../../../../../output/research12-completion/vite-cache-conversation",
  ),
  test: {
    ...base.test,
    projects: [
      {
        extends: true,
        test: {
          ...mcpTest,
          include: [
            "src/features/mcp/mcp-apps/**/*.browser.test.tsx",
            "src/features/mcp/conversation-mcp-apps/**/*.browser.test.tsx",
          ],
          browser: {
            ...mcpBrowser,
            commands: {
              ...mcpBrowser.commands,
              startConversationMcpFixture,
              stopConversationMcpFixture,
              inspectConversationMcp,
              conversationMcpMethods,
            },
          },
        },
      },
    ],
  },
};
