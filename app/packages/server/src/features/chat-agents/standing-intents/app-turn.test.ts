// Creating and firing a standing intent from a Bot chat inside Amble.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { providerRunOptions } from "../../agent-session/agent-run-options/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createStandingIntentHost } from "./host.js";
import { createStandingIntentStore } from "./store.js";
import { registerStandingIntentTools } from "./tool.js";
import type { AmbleRegisterTool } from "../../agent-tools/amble-tool-metadata/index.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

function setup() {
  const directory = mkdtempSync(path.join(tmpdir(), "standing-intents-app-"));
  dirs.push(directory);
  const host = createStandingIntentHost({ store: createStandingIntentStore({ directory }) });
  const call = (agentId: string, input: object) => {
    let run: ((input: unknown) => Promise<unknown>) | undefined;
    registerStandingIntentTools({ callerAgentId: agentId }, host, ((
      _name: string,
      _config: unknown,
      handler: (input: unknown) => Promise<unknown>,
    ) => {
      run = handler;
    }) as unknown as AmbleRegisterTool);
    return run!(input) as Promise<{ isError?: boolean; structuredContent: { code?: string } }>;
  };
  /** Runs `during` inside one person turn, then settles it as the manager would. */
  async function turn<T>(
    agentId: string,
    dotId: string,
    text: string,
    during: (context: string | undefined) => Promise<T>,
  ): Promise<T> {
    let settle = () => {};
    const settled = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const context = await host.beginAppTurn({ agentId, dotId, text, settled });
    try {
      return await during(context);
    } finally {
      settle();
      await settled;
    }
  }
  return { host, call, turn };
}

const reminder = {
  action: "create",
  description: "confirm the rollback owner",
  triggerKeywords: ["launch checklist"],
};
const later = "can we go over the launch checklist";

describe("standing intents in an in-app Bot chat", () => {
  it("are created during the person's turn and fire on a later message", async () => {
    const { call, turn } = setup();
    const created = await turn("chat-1", "dot-1", "remind me", () => call("chat-1", reminder));
    expect(created.isError).toBeUndefined();
    expect(await turn("chat-1", "dot-1", later, async (context) => context)).toContain(
      "confirm the rollback owner",
    );
  });

  it("do not fire on an unrelated message", async () => {
    const { call, turn } = setup();
    await turn("chat-1", "dot-1", "remind me", () => call("chat-1", reminder));
    expect(await turn("chat-1", "dot-1", "what's for lunch", async (c) => c)).toBeUndefined();
  });

  it("cover the same Bot's other chats by default, and no other Bot", async () => {
    const { call, turn } = setup();
    await turn("chat-1", "dot-1", "remind me", () => call("chat-1", reminder));
    expect(await turn("chat-3", "dot-2", later, async (c) => c)).toBeUndefined();
    expect(await turn("chat-2", "dot-1", later, async (c) => c)).toContain("rollback owner");
  });

  it("can be narrowed to the one chat", async () => {
    const { call, turn } = setup();
    await turn("chat-1", "dot-1", "remind me", () =>
      call("chat-1", { ...reminder, scope: "conversation" }),
    );
    expect(await turn("chat-2", "dot-1", later, async (c) => c)).toBeUndefined();
    expect(await turn("chat-1", "dot-1", later, async (c) => c)).toContain("rollback owner");
  });

  it("cannot be created once the turn has settled", async () => {
    const { call, turn } = setup();
    await turn("chat-1", "dot-1", "hello", async () => undefined);
    const refused = await call("chat-1", reminder);
    expect(refused.structuredContent.code).toBe("STANDING_INTENT_NO_CHAT");
  });
});

describe("which turns the manager offers", () => {
  const labels = {
    [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
      version: 1,
      dotId: "dot-1",
      name: "Scout",
      instructions: "Help",
      createdAt: 0,
    }),
  };
  function prepare(options: object | undefined, agentLabels: Record<string, string>) {
    const manager = new AgentManager({ logger: createTestLogger() });
    const beginAppTurn = vi.fn(async () => "REMINDER");
    manager.setStandingIntents({ beginAppTurn });
    const run = Reflect.get(AgentManager.prototype, "withStandingIntents") as (
      this: AgentManager,
      params: unknown,
      prepared: string,
    ) => Promise<unknown>;
    const params = {
      agent: { labels: agentLabels },
      agentId: "chat-1",
      pendingRun: { settledPromise: Promise.resolve() },
      prompt: later,
      options,
    };
    return { beginAppTurn, result: run.call(manager, params, "prepared") };
  }

  it.each([
    ["a message sent now", { personRequest: true }],
    ["a queued message", { personMessage: true }],
  ])("%s to a Bot gets the reminder", async (_name, options) => {
    expect(await prepare(options, labels).result).toBe("prepared\n\nREMINDER");
  });

  it.each([
    ["a schedule", { goalUserRequest: false }, labels],
    ["another agent's message", {}, labels],
    ["a turn with no options", undefined, labels],
    ["an ordinary chat", { personRequest: true }, {}],
  ])("%s gets nothing and no identity", async (_name, options, agentLabels) => {
    const { beginAppTurn, result } = prepare(options, agentLabels);
    expect(await result).toBe("prepared");
    expect(beginAppTurn).not.toHaveBeenCalled();
  });

  it("keeps the host flag away from the provider", () => {
    expect(providerRunOptions({ personMessage: true })).not.toHaveProperty("personMessage");
  });
});
