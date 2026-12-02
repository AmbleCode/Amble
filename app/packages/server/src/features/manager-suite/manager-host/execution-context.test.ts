import { describe, expect, it, vi } from "vitest";
import { ManagerTaskSchema, type ManagerPlacement } from "@getpaseo/protocol/manager";
import {
  ManagerError,
  managerDigest,
  type ManagerAuthority,
  type ManagerExecutionObservationCapture,
} from "../manager/index.js";
import { ManagerPeerError } from "../manager-peer/index.js";
import {
  createManagerTurnWitness,
  managerProducerQueueTaskId,
} from "../manager/native-evidence/index.js";
import {
  managerPeerExecutionRef,
  type ManagerPeerTerminal,
} from "../manager-peer-execution/index.js";
import { createManagerExecutionContext } from "./execution-context.js";

/** Adapter unit ports use an actual receipt owner, not a provider or native acceptance claim. */
function fixture() {
  const location = { hostId: "host", projectId: "project", workspaceId: "workspace" };
  const task = ManagerTaskSchema.parse({
    id: "task",
    managerId: "manager",
    revision: 4,
    resultRevision: 1,
    state: "in_review",
    request: "Write a report",
    outcome: "Checked report",
    createdAt: "2026-10-13T00:00:00Z",
    updatedAt: "2026-10-13T00:00:00Z",
    approved: {
      proposalRevision: 1,
      proposalDigest: "a".repeat(64),
      approvedAt: "2026-10-13T00:00:00Z",
      requestId: "human",
    },
    proposal: {
      revision: 1,
      digest: "a".repeat(64),
      title: "Report",
      outcome: "Checked report",
      projects: [{ ...location, name: "Project", hostName: "Host" }],
      teamId: "team",
      teamName: "Team",
      teamPurpose: "Reports",
      manifestRevision: 1,
      sources: [],
      sourceEvidence: [],
      steps: [
        {
          ...location,
          id: "write",
          specialistId: "writer",
          title: "Write",
          objective: "Write report",
          resource: { provider: "codex", model: "configured" },
          dependencyIds: [],
          dependencyFailure: "block",
          expectedOutputs: ["report.txt"],
          completionCriteria: ["Saved report"],
        },
      ],
      reviewer: {
        ...location,
        specialistId: "reviewer",
        role: "Reviewer",
        resource: { provider: "codex", model: "configured" },
        criteria: ["Complete"],
      },
      output: { ...location, path: "report.txt" },
      limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
    },
    deliverables: [],
  });
  const placement: ManagerPlacement = { ...location, agentId: "writer", parentAgentId: "parent" };
  const queueTaskId = managerProducerQueueTaskId(task.id, 1, "write", 0);
  type WitnessInput = Parameters<typeof createManagerTurnWitness>[0];
  const witness = createManagerTurnWitness({
    batch: { parentId: "parent", requestId: "batch" } as WitnessInput["batch"],
    task: {
      id: queueTaskId,
      agentId: "writer",
      messageId: "message",
      objective: "Write report",
    } as WitnessInput["task"],
    hostId: "host",
    messageId: "message",
    turnId: "turn",
    terminalTurnId: "turn",
    prompt: "Write report",
    conversation: { provider: "codex", nativeId: "native" },
    committed: {
      epoch: "epoch",
      rows: [
        {
          seq: 1,
          turnId: "turn",
          item: { type: "user_message", clientMessageId: "message", text: "Write report" },
        },
        { seq: 2, turnId: "turn", item: { type: "assistant_message", text: "Saved report" } },
      ] as WitnessInput["committed"]["rows"],
    },
  });
  const execution = managerPeerExecutionRef({ proposal: task.proposal, generation: 0 });
  const terminals: ManagerPeerTerminal[] = [
    {
      stepId: "write",
      owner: {
        coreTaskId: task.id,
        proposalRevision: 1,
        proposalDigest: task.proposal.digest,
        executionGeneration: 0,
      },
      execution,
      placement,
      terminal: { kind: "completed", witness },
    },
  ];
  let fresh = false;
  let revoked = false;
  let hold: (() => Promise<void>) | undefined;
  const events: string[] = [];
  const authority: ManagerAuthority = {
    principalKey: "owner",
    requestId: "read",
    origin: "continuation",
    assertCurrent() {
      if (revoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
    },
    assertScope() {
      this.assertCurrent();
    },
  };
  const effective = () => ({
    task,
    approvedEnvelope: task.proposal,
    execution,
    steps: task.proposal.steps,
    assertCurrent: () => authority.assertCurrent(),
  });
  const issued = new WeakSet<ManagerExecutionObservationCapture>();
  const baselines = new WeakMap<ManagerExecutionObservationCapture, string>();
  const readExecutionObservations = vi.fn(
    async (
      supplied: typeof task,
      actor: ManagerAuthority,
      previous?: ManagerExecutionObservationCapture,
    ): Promise<ManagerExecutionObservationCapture> => {
      events.push("observe");
      actor.assertCurrent();
      expect(supplied).toBe(task);
      if (hold) await hold();
      actor.assertCurrent();
      const baseline = managerDigest([task, terminals]);
      if (previous && (!issued.has(previous) || baselines.get(previous) !== baseline))
        throw new ManagerError("MANAGER_RESULT_STALE");
      fresh = true;
      const capture: ManagerExecutionObservationCapture = {
        ...effective(),
        producerTerminals: structuredClone(terminals),
        assertCurrent() {
          actor.assertCurrent();
          if (!fresh) throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
          if (managerDigest([task, terminals]) !== baseline)
            throw new ManagerError("MANAGER_RESULT_STALE");
        },
      };
      issued.add(capture);
      baselines.set(capture, baseline);
      return capture;
    },
  );
  const getProducerTerminal = vi.fn(() => {
    events.push("getter");
    authority.assertCurrent();
    if (!fresh) throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
    return terminals[0];
  });
  const runtime = {
    service: {
      getEffectiveExecution: vi.fn(effective),
      getProducerTerminal,
      readExecutionObservations,
    },
    store: { getTask: () => ({ task }) },
  } as unknown as ReturnType<Parameters<typeof createManagerExecutionContext>[0]["runtime"]>;
  return {
    task,
    authority,
    events,
    terminals,
    runtime,
    readExecutionObservations,
    getProducerTerminal,
    reader: createManagerExecutionContext({ runtime: () => runtime }),
    expire: () => {
      fresh = false;
    },
    revoke: () => {
      revoked = true;
    },
    hold: (wait: () => Promise<void>) => {
      hold = wait;
    },
  };
}

describe("native execution context observation", () => {
  it("reads actual observations before consulting an expired producer getter", async () => {
    const f = fixture();
    const context = await f.reader.read(f.task, f.authority);
    expect(f.events[0]).toBe("observe");
    expect(context.steps).toEqual([
      { stepId: "write", title: "Write", status: "completed", dependencyFailure: "block" },
    ]);
    f.reader.assertCurrent(f.task, context, f.authority);
  });

  it("reuses the operation capture only through another genuine read", async () => {
    const f = fixture();
    const original = await f.reader.read(f.task, f.authority);
    f.expire();
    expect(() => f.reader.assertCurrent(f.task, original, f.authority)).toThrow(
      "MANAGER_PEER_EXPIRED",
    );
    const refreshed = await f.reader.read(f.task, f.authority);
    expect(refreshed).toEqual(original);
    const first = await f.readExecutionObservations.mock.results[0]!.value;
    expect(f.readExecutionObservations.mock.calls[1]![2]).toBe(first);
    f.reader.assertCurrent(f.task, original, f.authority);
  });

  it("denies revocation during the awaited native observation", async () => {
    const f = fixture();
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    f.hold(() => held);
    const reading = f.reader.read(f.task, f.authority);
    f.revoke();
    release();
    await expect(reading).rejects.toThrow("MANAGER_ACCESS_DENIED");
    expect(f.getProducerTerminal).not.toHaveBeenCalled();
  });

  it.each(["task", "native"] as const)(
    "cannot rebase %s changes onto an earlier capture",
    async (change) => {
      const f = fixture();
      const context = await f.reader.read(f.task, f.authority);
      if (change === "task") f.task.resultRevision++;
      else {
        const entry = f.terminals[0]!;
        if (entry.terminal.kind !== "completed") throw new Error("Expected completed fixture");
        entry.terminal.witness.conversation.nativeId = "changed";
      }
      await expect(f.reader.read(f.task, f.authority)).rejects.toThrow("MANAGER_RESULT_STALE");
      expect(() => f.reader.assertCurrent(f.task, context, f.authority)).toThrow();
    },
  );

  it("keeps the final synchronous expiry fence without implicitly reading", async () => {
    const f = fixture();
    const context = await f.reader.read(f.task, f.authority);
    f.expire();
    expect(() => f.reader.assertCurrent(f.task, context, f.authority)).toThrow(
      "MANAGER_PEER_EXPIRED",
    );
    expect(f.readExecutionObservations).toHaveBeenCalledTimes(1);
  });

  it("denies when the native observation owner is unavailable", async () => {
    const f = fixture();
    Reflect.deleteProperty(f.runtime.service, "readExecutionObservations");
    await expect(f.reader.read(f.task, f.authority)).rejects.toThrow("MANAGER_UNAVAILABLE");
    expect(f.getProducerTerminal).not.toHaveBeenCalled();
  });
});
