import { describe, expect, it, vi } from "vitest";
import type { BotHandoffEnvelope } from "../bot-escalation/index.js";
import { BotHandoffError } from "../bot-escalation/index.js";
import {
  BotHandoffRecoveryService,
  type HandoffRecoveryDeliveryRequest,
  type HandoffRecoveryLive,
  type HandoffRecoveryPartyInfo,
} from "./service.js";
import type { HandoffLedgerRecord } from "./store.js";

const PARTIES: Record<string, HandoffRecoveryPartyInfo> = {
  "agent-a": { agentId: "agent-a", botId: "a", name: "Writer", projectIds: ["p1"] },
  "agent-b": { agentId: "agent-b", botId: "b", name: "Reviewer", projectIds: ["p1"] },
  "agent-c": { agentId: "agent-c", botId: "c", name: "Editor", projectIds: ["p1"] },
};

function fixture() {
  let records: HandoffLedgerRecord[] = [];
  let live: HandoffRecoveryLive["state"] = "idle";
  let now = 1000;
  const delivered: HandoffRecoveryDeliveryRequest[] = [];
  let deliverFailure: Error | null = null;
  let nextRunToken: string | null = "run-after-delivery";
  const stopRun = vi.fn(async () => "settled" as const);
  const targets = vi.fn(async () => [{ agentId: "agent-c", botId: "c", name: "Editor" }]);
  const store = {
    load: async () => records.map((record) => structuredClone(record)),
    save: async (next: readonly HandoffLedgerRecord[]) => {
      records = next.map((record) => structuredClone(record));
    },
  };
  const service = new BotHandoffRecoveryService({
    store,
    describe: async (ids) =>
      new Map(ids.flatMap((id) => (PARTIES[id] ? [[id, PARTIES[id]] as const] : []))),
    live: async () => ({ state: live }),
    targets,
    deliver: async (input) => {
      delivered.push(input);
      if (deliverFailure) throw deliverFailure;
      return { runToken: nextRunToken };
    },
    stopRun,
    now: () => ++now,
  });
  return {
    service,
    delivered,
    targets,
    stopRun,
    setLive: (next: HandoffRecoveryLive["state"]) => {
      live = next;
    },
    setNextRunToken: (next: string | null) => {
      nextRunToken = next;
    },
    failDelivery: (error: Error | null) => {
      deliverFailure = error;
    },
    records: () => records,
  };
}

const envelope = (overrides: Partial<BotHandoffEnvelope> = {}): BotHandoffEnvelope => ({
  askerAgentId: "agent-a",
  askerName: "Writer",
  runId: "run-1",
  depth: 1,
  rootAgentId: "agent-a",
  task: "Draft the launch note",
  constraints: "One page",
  ...overrides,
});

const owner = { ownerAllowed: () => true };

async function seeded(runToken: string | null = null) {
  const f = fixture();
  await f.service.recordDelivered({
    assignmentId: "handoff-1",
    targetAgentId: "agent-b",
    runToken,
    envelope: envelope(),
    reused: false,
  });
  return f;
}

describe("handoff recovery service", () => {
  it("lists who is waiting on whom and why, with eligible other Bots only", async () => {
    const f = await seeded();
    const result = await f.service.execute(owner, { action: "list" });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: "handoff-1",
      revision: 1,
      from: { agentId: "agent-a", name: "Writer" },
      to: { agentId: "agent-b", name: "Reviewer" },
      task: "Draft the launch note",
      status: "waiting",
      reason: "no_reply",
      ran: false,
      attempts: 1,
      targets: [{ agentId: "agent-c", name: "Editor" }],
    });
    expect(f.targets).toHaveBeenCalledWith("agent-a", "agent-b");

    f.setLive("working");
    const working = await f.service.execute(owner, { action: "list" });
    expect(working.items[0]).toMatchObject({ reason: "working", ran: true });

    f.setLive("waiting_for_you");
    const needsYou = await f.service.execute(owner, { action: "list" });
    expect(needsYou.items[0]).toMatchObject({ reason: "waiting_for_you", ran: true });
  });

  it("scopes a list to one room and hides answered handoffs", async () => {
    const f = await seeded();
    expect((await f.service.execute(owner, { action: "list", projectId: "other" })).items).toEqual(
      [],
    );
    expect(
      (await f.service.execute(owner, { action: "list", projectId: "p1" })).items,
    ).toHaveLength(1);
    await f.service.recordTargetFinished("agent-b", {
      outcome: "completed",
      progress: "Here is the note.",
    });
    expect((await f.service.execute(owner, { action: "list" })).items).toEqual([]);
  });

  it("refuses a Viewer before reading anything", async () => {
    const f = fixture();
    await expect(
      f.service.execute({ ownerAllowed: () => false }, { action: "list" }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_DENIED");
    expect(f.targets).not.toHaveBeenCalled();
  });

  it("requires the Owner to acknowledge work that already ran or is running", async () => {
    const f = await seeded();
    f.setLive("working");
    await expect(
      f.service.execute(owner, {
        action: "retry",
        handoffId: "handoff-1",
        expectedRevision: 1,
        actionId: "act-1",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_ACKNOWLEDGE_REQUIRED");
    expect(f.delivered).toEqual([]);

    f.setLive("idle");
    await f.service.recordTargetFinished("agent-b", {
      outcome: "failed",
      progress: "Provider error",
    });
    const failed = await f.service.execute(owner, { action: "list" });
    expect(failed.items[0]).toMatchObject({
      status: "failed",
      reason: "run_failed",
      lastProgress: "Provider error",
      ran: true,
      revision: 2,
    });
    await expect(
      f.service.execute(owner, {
        action: "retry",
        handoffId: "handoff-1",
        expectedRevision: 2,
        actionId: "act-2",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_ACKNOWLEDGE_REQUIRED");

    const retried = await f.service.execute(owner, {
      action: "retry",
      handoffId: "handoff-1",
      expectedRevision: 2,
      actionId: "act-3",
      acknowledgeRan: true,
    });
    expect(retried).toMatchObject({ outcome: "retried", handoffId: "handoff-1" });
    expect(f.delivered).toEqual([
      expect.objectContaining({
        action: "retry",
        handoffId: "handoff-1",
        targetAgentId: "agent-b",
        task: "Draft the launch note",
        constraints: "One page",
        depth: 1,
      }),
    ]);
    expect(retried.items[0]).toMatchObject({
      status: "waiting",
      reason: "no_reply",
      ran: false,
      lastProgress: null,
      attempts: 2,
      revision: 3,
    });
  });

  it("rejects a stale revision and never sends", async () => {
    const f = await seeded();
    await expect(
      f.service.execute(owner, {
        action: "pause",
        handoffId: "handoff-1",
        expectedRevision: 9,
        actionId: "pause-1",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_STALE");
    expect(f.records()[0]!.paused).toBe(false);
  });

  it("dedupes an action id so a repeated request sends only once", async () => {
    const f = await seeded();
    const request = {
      action: "retry" as const,
      handoffId: "handoff-1",
      expectedRevision: 1,
      actionId: "retry-once",
    };
    const first = await f.service.execute(owner, request);
    const second = await f.service.execute(owner, request);
    expect(first.outcome).toBe("retried");
    expect(second.outcome).toBe("retried");
    expect(f.delivered).toHaveLength(1);
    expect(f.records()[0]!.attempts).toHaveLength(2);
  });

  it("pauses the target's exact running invocation and continues under the same limits", async () => {
    const f = await seeded("run-1");
    f.setLive("working");
    const paused = await f.service.execute(owner, {
      action: "pause",
      handoffId: "handoff-1",
      expectedRevision: 1,
      actionId: "pause",
    });
    expect(paused.outcome).toBe("paused");
    expect(f.stopRun).toHaveBeenCalledWith("agent-b", "run-1");
    expect(paused.items[0]).toMatchObject({
      status: "paused",
      reason: "paused",
      ran: true,
      revision: 2,
    });

    await expect(
      f.service.execute(owner, {
        action: "resume",
        handoffId: "handoff-1",
        expectedRevision: 2,
        actionId: "resume-no-ack",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_ACKNOWLEDGE_REQUIRED");
    expect(f.delivered).toEqual([]);

    f.setLive("idle");
    f.setNextRunToken("run-2");
    const resumed = await f.service.execute(owner, {
      action: "resume",
      handoffId: "handoff-1",
      expectedRevision: 2,
      actionId: "resume",
      acknowledgeRan: true,
    });
    expect(resumed.outcome).toBe("resumed");
    expect(resumed.items[0]).toMatchObject({ status: "waiting", revision: 3, attempts: 2 });
    expect(f.delivered).toEqual([
      expect.objectContaining({
        action: "resume",
        handoffId: "handoff-1",
        targetAgentId: "agent-b",
        task: "Draft the launch note",
        depth: 1,
      }),
    ]);
    expect(f.stopRun).toHaveBeenCalledOnce();
    expect(f.records()[0]!.paused).toBe(false);
  });

  it("refuses to mark paused when the target run could not be stopped", async () => {
    const f = await seeded("run-1");
    f.stopRun.mockResolvedValueOnce("refused");
    await expect(
      f.service.execute(owner, {
        action: "pause",
        handoffId: "handoff-1",
        expectedRevision: 1,
        actionId: "pause-refused",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_STOP_FAILED");
    expect(f.records()[0]!.paused).toBe(false);
    expect(f.records()[0]!.revision).toBe(1);
  });

  it("pauses from a stopped delivery and continues by re-sending it", async () => {
    const f = await seeded();
    const paused = await f.service.execute(owner, {
      action: "pause",
      handoffId: "handoff-1",
      expectedRevision: 1,
      actionId: "pause",
    });
    expect(paused.items[0]).toMatchObject({ status: "paused", reason: "paused", revision: 2 });
    expect(f.stopRun).not.toHaveBeenCalled();
    const resumed = await f.service.execute(owner, {
      action: "resume",
      handoffId: "handoff-1",
      expectedRevision: 2,
      actionId: "resume",
    });
    expect(resumed.outcome).toBe("resumed");
    expect(resumed.items[0]).toMatchObject({ status: "waiting", revision: 3 });
    expect(f.delivered).toHaveLength(1);
  });

  it("gives the work to another allowed Bot and ignores the old Bot finishing", async () => {
    const f = await seeded();
    const reassigned = await f.service.execute(owner, {
      action: "reassign",
      handoffId: "handoff-1",
      expectedRevision: 1,
      actionId: "move-1",
      targetAgentId: "agent-c",
    });
    expect(reassigned.outcome).toBe("reassigned");
    expect(reassigned.items[0]).toMatchObject({
      to: { agentId: "agent-c", name: "Editor" },
      status: "waiting",
      attempts: 2,
      revision: 2,
    });
    expect(f.delivered[0]).toMatchObject({
      action: "reassign",
      targetAgentId: "agent-c",
      previousTargetAgentId: "agent-b",
    });
    await f.service.recordTargetFinished("agent-b", {
      outcome: "completed",
      progress: "Old reply",
    });
    expect((await f.service.execute(owner, { action: "list" })).items).toHaveLength(1);
    await f.service.recordTargetFinished("agent-c", {
      outcome: "completed",
      progress: "New reply",
    });
    expect((await f.service.execute(owner, { action: "list" })).items).toEqual([]);
  });

  it("refuses giving it to the same Bot or after it already answered", async () => {
    const f = await seeded();
    await expect(
      f.service.execute(owner, {
        action: "reassign",
        handoffId: "handoff-1",
        expectedRevision: 1,
        actionId: "move-same",
        targetAgentId: "agent-b",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_INVALID");
    await f.service.recordTargetFinished("agent-b", {
      outcome: "completed",
      progress: "Done",
    });
    await expect(
      f.service.execute(owner, {
        action: "retry",
        handoffId: "handoff-1",
        expectedRevision: 2,
        actionId: "retry-done",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_DONE");
    expect(f.delivered).toEqual([]);
  });

  it("maps existing handoff limits and refusals to recovery errors", async () => {
    const f = await seeded();
    f.failDelivery(new BotHandoffError("BOT_HANDOFF_TARGET_NOT_ALLOWED"));
    await expect(
      f.service.execute(owner, {
        action: "retry",
        handoffId: "handoff-1",
        expectedRevision: 1,
        actionId: "retry-denied",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_NOT_ALLOWED");
    f.failDelivery(new BotHandoffError("BOT_HANDOFF_CHAIN_EXCEEDED"));
    await expect(
      f.service.execute(owner, {
        action: "retry",
        handoffId: "handoff-1",
        expectedRevision: 1,
        actionId: "retry-limit",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_LIMIT");
    f.failDelivery(new BotHandoffError("BOT_HANDOFF_DELIVERY_FAILED"));
    await expect(
      f.service.execute(owner, {
        action: "retry",
        handoffId: "handoff-1",
        expectedRevision: 1,
        actionId: "retry-failed",
      }),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_FAILED");
    const listed = await f.service.execute(owner, { action: "list" });
    expect(listed.items[0]).toMatchObject({
      status: "failed",
      reason: "delivery_failed",
      ran: false,
      revision: 2,
    });
  });

  it("records a failed delivery so the Owner can retry it", async () => {
    const f = fixture();
    await f.service.recordDeliveryFailed({
      assignmentId: "handoff-failed",
      targetAgentId: "agent-b",
      envelope: envelope(),
    });
    const result = await f.service.execute(owner, { action: "list" });
    expect(result.items[0]).toMatchObject({
      id: "handoff-failed",
      status: "failed",
      reason: "delivery_failed",
      ran: false,
      attempts: 1,
    });
  });

  it("reports an unreadable ledger as unavailable", async () => {
    const service = new BotHandoffRecoveryService({
      store: {
        load: async () => {
          throw new Error("damaged");
        },
        save: async () => {},
      },
      describe: async () => new Map(),
      live: async () => ({ state: "unknown" }),
      targets: async () => [],
      deliver: async () => {},
      stopRun: async () => "settled",
    });
    await expect(service.execute(owner, { action: "list" })).rejects.toThrow(
      "BOT_HANDOFF_RECOVERY_UNAVAILABLE",
    );
  });
});
