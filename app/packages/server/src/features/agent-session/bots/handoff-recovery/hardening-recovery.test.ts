import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { createChordsBotHardening } from "../agent-tools/hardening.js";
import { BotHandoffError } from "../bot-escalation/index.js";

const label = (dotId: string) => ({
  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: dotId,
    instructions: "x",
    createdAt: 1,
  }),
});
const bots = [
  { agentId: "bot-a", labels: label("dot-a"), title: "Writer" },
  { agentId: "bot-b", labels: label("dot-b"), title: "Reviewer" },
  { agentId: "bot-c", labels: label("dot-c"), title: "Editor" },
];

function fixture(
  options: {
    env?: Record<string, string>;
    authorize?: (caller: string, target?: string) => Promise<boolean>;
    coordinatorScope?: (dotId: string) => Promise<ReadonlySet<string> | null>;
    currentRun?: (agentId: string) => string | null;
  } = {},
) {
  const sent: string[] = [];
  const ledger: { delivered: unknown[]; failed: unknown[] } = { delivered: [], failed: [] };
  const hardening = createChordsBotHardening({
    paseoHome: mkdtempSync(path.join(tmpdir(), "chords-recovery-")),
    env: options.env ?? {},
    readIsolationPreference: async () => undefined,
    provisionHostWorkspace: async ({ botId }) => ({ workspaceId: `ws-${botId}` }),
    isWebAccessOn: () => true,
    authorize: options.authorize ?? (async () => true),
    coordinatorHandoffScope: options.coordinatorScope,
    listBots: async () => bots,
    resolveConversation: async (id) => ({ conversationId: id, ownerVisible: true }),
    raiseNeedsInput: async () => {},
    currentRunId: options.currentRun ?? (() => "run-1"),
    sendPrompt: async ({ prompt }) => {
      sent.push(prompt);
    },
    handoffLedger: {
      delivered: async (event) => {
        ledger.delivered.push(event);
      },
      failed: async (event) => {
        ledger.failed.push(event);
      },
    },
    announce: async () => {},
    log: () => {},
  });
  return { hardening, sent, ledger };
}

describe("ChordsBotHardening handoff recovery", () => {
  it("records a delivered handoff and its target for the Owner ledger", async () => {
    const f = fixture();
    const result = await f.hardening.handoff.handoff("bot-a", {
      targetAgentId: "bot-b",
      task: "Check the launch note",
    });
    expect(f.ledger.delivered).toEqual([
      expect.objectContaining({
        assignmentId: result.delivery.assignmentId,
        targetAgentId: "bot-b",
        reused: false,
        envelope: expect.objectContaining({ askerAgentId: "bot-a", task: "Check the launch note" }),
      }),
    ]);
    expect(f.sent).toHaveLength(1);
  });

  it("lists the other allowed Bots and sends a retry through the same limits", async () => {
    const f = fixture({ env: { BOT_HANDOFF_MAX_CHAIN: "4" } });
    await f.hardening.handoff.handoff("bot-a", { targetAgentId: "bot-b", task: "Check it" });
    expect(await f.hardening.handoffTargets("bot-a", "bot-b")).toEqual([
      { agentId: "bot-c", botId: "dot-c", name: "Editor" },
    ]);
    await f.hardening.recoverHandoff({
      action: "retry",
      handoffId: "handoff-1",
      askerAgentId: "bot-a",
      askerName: "Writer",
      targetAgentId: "bot-b",
      rootAgentId: "bot-a",
      depth: 1,
      task: "Check it",
    });
    expect(f.sent).toHaveLength(2);
    expect(f.ledger.delivered).toHaveLength(1);
  });

  it("reassigns to another allowed Bot and keeps the old assignment separate", async () => {
    const f = fixture({ env: { BOT_HANDOFF_MAX_CHAIN: "5" } });
    const first = await f.hardening.handoff.handoff("bot-a", {
      targetAgentId: "bot-b",
      task: "Check it",
    });
    await f.hardening.recoverHandoff({
      action: "reassign",
      handoffId: first.delivery.assignmentId,
      askerAgentId: "bot-a",
      askerName: "Writer",
      targetAgentId: "bot-c",
      previousTargetAgentId: "bot-b",
      rootAgentId: "bot-a",
      depth: 1,
      task: "Check it",
    });
    const next = await f.hardening.handoff.handoff("bot-a", {
      targetAgentId: "bot-b",
      task: "A different task",
    });
    expect(next.delivery.assignmentId).not.toBe(first.delivery.assignmentId);
    expect(f.sent).toHaveLength(3);
  });

  it("refuses when authorization, the allowlist, depth or the exchange cap refuses", async () => {
    const denied = fixture({ authorize: async () => false });
    await expect(
      denied.hardening.recoverHandoff({
        action: "retry",
        handoffId: "h",
        askerAgentId: "bot-a",
        askerName: "Writer",
        targetAgentId: "bot-b",
        rootAgentId: "bot-a",
        depth: 1,
        task: "Task",
      }),
    ).rejects.toMatchObject({ code: "BOT_HANDOFF_TARGET_NOT_ALLOWED" });

    const disabled = fixture({ env: { BOT_HANDOFF_MAX_DEPTH: "0" } });
    await expect(
      disabled.hardening.recoverHandoff({
        action: "retry",
        handoffId: "h",
        askerAgentId: "bot-a",
        askerName: "Writer",
        targetAgentId: "bot-b",
        rootAgentId: "bot-a",
        depth: 1,
        task: "Task",
      }),
    ).rejects.toThrow(BotHandoffError);

    const capped = fixture({ env: { BOT_HANDOFF_MAX_CHAIN: "1" } });
    await capped.hardening.handoff.handoff("bot-a", { targetAgentId: "bot-b", task: "Once" });
    await expect(
      capped.hardening.recoverHandoff({
        action: "retry",
        handoffId: "handoff-1",
        askerAgentId: "bot-a",
        askerName: "Writer",
        targetAgentId: "bot-b",
        rootAgentId: "bot-a",
        depth: 1,
        task: "Once",
      }),
    ).rejects.toMatchObject({ code: "BOT_HANDOFF_CHAIN_EXCEEDED" });
    expect(capped.sent).toHaveLength(1);
  });

  it("narrows recovery targets to the Coordinator's project room", async () => {
    const f = fixture({
      coordinatorScope: async (dotId) => (dotId === "coordinator-p1" ? new Set(["dot-c"]) : null),
    });
    expect(await f.hardening.handoffTargets("coordinator-p1", "bot-c")).toEqual([]);
    expect(await f.hardening.handoffTargets("coordinator-p1", "bot-b")).toEqual([]);
  });
});
