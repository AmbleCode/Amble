import { expect, test, vi } from "vitest";
import type { AgentManager } from "./agent/agent-manager.js";
import type { StructuredAgentGenerationWithFallbackOptions } from "./agent/agent-response-loop.js";
import { generateConversationTitle } from "./conversation-title-generator.js";

function createLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

test("generates a topic title from the opening conversation without using coding-task language", async () => {
  const calls: StructuredAgentGenerationWithFallbackOptions<unknown>[] = [];
  async function generateStructured<T>(
    options: StructuredAgentGenerationWithFallbackOptions<T>,
  ): Promise<T> {
    calls.push(options as StructuredAgentGenerationWithFallbackOptions<unknown>);
    return { title: "Roman Holiday Planning" } as T;
  }

  const title = await generateConversationTitle({
    agentManager: {} as AgentManager,
    cwd: "/tmp/chat",
    firstAgentContext: {
      prompt: "Help me plan a week in Rome focused on architecture and quiet restaurants",
    },
    logger: createLogger(),
    deps: { generateStructuredAgentResponseWithFallback: generateStructured },
  });

  expect(title).toBe("Roman Holiday Planning");
  expect(calls).toHaveLength(1);
  const call = calls[0];
  if (!call) throw new Error("expected structured generation call");
  expect(call).toMatchObject({
    cwd: "/tmp/chat",
    schemaName: "ConversationTitle",
    persistSession: false,
    agentConfigOverrides: {
      title: "Conversation title generator",
      internal: true,
    },
  });
  expect(call.prompt).toContain("Name the central topic or goal");
  expect(call.prompt).toContain("3 to 6 words");
  expect(call.prompt).not.toContain("git branch");
  expect(call.prompt).not.toContain("actionable task label");
});

test("does not invoke a provider when the opening conversation has no naming context", async () => {
  const generateStructured = vi.fn();

  await expect(
    generateConversationTitle({
      agentManager: {} as AgentManager,
      cwd: "/tmp/chat",
      firstAgentContext: {},
      logger: createLogger(),
      deps: { generateStructuredAgentResponseWithFallback: generateStructured },
    }),
  ).resolves.toBeNull();
  expect(generateStructured).not.toHaveBeenCalled();
});
