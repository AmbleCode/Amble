import { describe, expect, it, vi } from "vitest";
import type { AgentManager } from "../../../../server/agent/agent-manager.js";
import type { GenerateConversationTitleOptions } from "../../../../server/conversation-title-generator.js";
import { resolveCreateAgentTitles } from "../../../../server/agent/create-agent-title.js";
import { cleanBotChatTitle, createBotChatTitler, type BotChatTitleAgent } from "./index.js";

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function fixture(agent: BotChatTitleAgent | null, generated = "Supplier contract renewal") {
  let current = agent;
  const generate = vi.fn(async (_options: GenerateConversationTitleOptions) => generated);
  const setAgentTitle = vi.fn(async (_id: string, title: string) => {
    if (current) current = { ...current, title };
  });
  const retitleChat = vi.fn(async () => "updated" as const);
  const titler = createBotChatTitler({
    agentManager: {} as AgentManager,
    readAgent: () => current,
    setAgentTitle,
    retitleChat,
    generate,
    logger,
  });
  return {
    titler,
    generate,
    setAgentTitle,
    retitleChat,
    setCurrent: (next: BotChatTitleAgent | null) => {
      current = next;
    },
  };
}

describe("Bot chat titles", () => {
  it("names a chat from its first message using its model and never repeats", async () => {
    const f = fixture({
      title: "can you look at this",
      cwd: "/tmp/bot",
      provider: "anthropic",
      model: "claude-haiku",
      thinkingOptionId: null,
    });
    f.titler("agent", "can you look at this");
    await flush();
    expect(f.generate).toHaveBeenCalledTimes(1);
    expect(f.generate.mock.calls[0]?.[0]).toMatchObject({
      currentSelection: {
        provider: "anthropic",
        model: "claude-haiku",
      },
    });
    expect(f.retitleChat).toHaveBeenCalledWith({
      agentId: "agent",
      previousTitle: "can you look at this",
      title: "Supplier contract renewal",
    });
    expect(f.setAgentTitle).toHaveBeenCalledWith("agent", "Supplier contract renewal");
  });

  it("redacts secrets before the excerpt reaches the title model", async () => {
    const secret = "sk-abcdefghijklmnopqrstuvwxyz123456";
    const message = `check this key ${secret}`;
    const f = fixture({
      // The chat still carries the provisional title derived from its first message.
      title: resolveCreateAgentTitles({ initialPrompt: message }).provisionalTitle,
      cwd: "/tmp/bot",
      provider: "anthropic",
      model: "claude-haiku",
      thinkingOptionId: null,
    });
    f.titler("agent", message);
    await flush();
    const prompt = JSON.stringify(f.generate.mock.calls[0]?.[0]?.firstAgentContext);
    expect(prompt).not.toContain(secret);
    expect(prompt).toContain("[redacted]");
  });

  it("never overwrites a title the person chose", async () => {
    const f = fixture({
      title: "My chosen title",
      cwd: "/tmp/bot",
      provider: "anthropic",
      model: "claude-haiku",
      thinkingOptionId: null,
    });
    f.titler("agent", "plan a launch");
    await flush();
    expect(f.generate).not.toHaveBeenCalled();
    expect(f.setAgentTitle).not.toHaveBeenCalled();
  });

  it("does not overwrite a rename that lands while the title is generating", async () => {
    const f = fixture({
      title: "plan a launch",
      cwd: "/tmp/bot",
      provider: "anthropic",
      model: "claude-haiku",
      thinkingOptionId: null,
    });
    f.generate.mockImplementation(async () => {
      f.setCurrent({
        title: "My renamed chat",
        cwd: "/tmp/bot",
        provider: "anthropic",
        model: "claude-haiku",
        thinkingOptionId: null,
      });
      return "Launch planning";
    });
    f.titler("agent", "plan a launch");
    await flush();
    expect(f.setAgentTitle).not.toHaveBeenCalled();
  });

  it("leaves a person-owned Bot chat title alone", async () => {
    const f = fixture({
      title: "plan a launch",
      cwd: "/tmp/bot",
      provider: "anthropic",
      model: "claude-haiku",
      thinkingOptionId: null,
    });
    f.retitleChat.mockResolvedValue("user-set" as never);
    f.titler("agent", "plan a launch");
    await flush();
    expect(f.retitleChat).toHaveBeenCalled();
    expect(f.setAgentTitle).not.toHaveBeenCalled();
  });

  it("cleans quotes, labels, markdown and trailing punctuation", () => {
    expect(cleanBotChatTitle('Title: "**Supplier contract renewal...**"')).toBe(
      "Supplier contract renewal",
    );
    expect(cleanBotChatTitle("# Q3 invoice follow-up!")).toBe("Q3 invoice follow-up");
    expect(cleanBotChatTitle("a".repeat(120))).toHaveLength(80);
  });
});
