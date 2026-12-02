import type { ToolCallTimelineItem } from "@getpaseo/protocol/agent-types";
declare module "vitest/browser" {
  interface BrowserCommands {
    startConversationMcpFixture(provider?: "codex" | "opaque-native-account"): Promise<{
      url: string;
      item: ToolCallTimelineItem | null;
      agentId: string;
      workspaceId: string;
      cwd: string;
    }>;
    stopConversationMcpFixture(): Promise<void>;
    inspectConversationMcp(action?: string): Promise<Record<string, string | undefined>>;
    conversationMcpMethods(): Promise<string[]>;
  }
}
