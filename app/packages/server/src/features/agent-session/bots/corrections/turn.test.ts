import { describe, expect, it, vi } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { AgentManager } from "../../../../server/agent/agent-manager.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { providerRunOptions } from "../../agent-run-options/index.js";

const labels = {
  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId: "dot-1",
    name: "Scout",
    instructions: "Help",
    createdAt: 0,
  }),
};

function prepare(
  options: object | undefined,
  agentLabels: Record<string, string>,
  recorded: string | null = null,
) {
  const manager = new AgentManager({ logger: createTestLogger() });
  const observeOwnerMessage = vi.fn(async () => {});
  manager.setBotCorrections({
    botIdOf: async (agent) => (BOT_AGENT_DESCRIPTOR_LABEL in agent.labels ? "dot-1" : recorded),
    observeOwnerMessage,
    turnContext: async () => "RULES",
  });
  const run = Reflect.get(AgentManager.prototype, "withBotCorrections") as (
    this: AgentManager,
    params: unknown,
    prepared: string,
  ) => Promise<unknown>;
  const params = {
    agent: { id: "chat-1", labels: agentLabels },
    agentId: "chat-1",
    prompt: "shorter please",
    options,
  };
  return { observeOwnerMessage, result: run.call(manager, params, "prepared") };
}

describe("corrections in a Bot turn", () => {
  it("reads the owner's own message and adds the approved rules", async () => {
    const turn = prepare({ ownerMessage: true }, labels);
    expect(await turn.result).toBe("prepared\n\nRULES");
    expect(turn.observeOwnerMessage).toHaveBeenCalledWith({
      agentId: "chat-1",
      dotId: "dot-1",
      text: "shorter please",
    });
  });

  it("adds rules to other turns without reading them", async () => {
    for (const options of [undefined, { personRequest: true }, { personMessage: true }]) {
      const turn = prepare(options, labels);
      expect(await turn.result).toBe("prepared\n\nRULES");
      expect(turn.observeOwnerMessage).not.toHaveBeenCalled();
    }
  });

  it("knows a Bot made in the app, whose chat carries no label", async () => {
    const turn = prepare({ ownerMessage: true }, {}, "dot-app");
    expect(await turn.result).toBe("prepared\n\nRULES");
    expect(turn.observeOwnerMessage).toHaveBeenCalledWith({
      agentId: "chat-1",
      dotId: "dot-app",
      text: "shorter please",
    });
  });

  it("leaves ordinary chats alone", async () => {
    const turn = prepare({ ownerMessage: true }, {});
    expect(await turn.result).toBe("prepared");
    expect(turn.observeOwnerMessage).not.toHaveBeenCalled();
  });

  it("never reaches a provider", () => {
    expect(providerRunOptions({ ownerMessage: true })).not.toHaveProperty("ownerMessage");
  });
});
