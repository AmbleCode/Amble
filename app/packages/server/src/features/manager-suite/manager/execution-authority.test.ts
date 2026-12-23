import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { ManagerStore } from "./store.js";
import { ManagerExecutionController } from "./execution.js";
import { ManagerError } from "./errors.js";
import { managerDigest } from "./digest.js";
import { ManagerDelegationSchema } from "./delegation.js";
import { managerEffectiveExecution } from "./effective-execution.js";
import { cancelTask, progressTask } from "./task-mutations.js";
import { fixtureTime, proposal, task } from "./test-fixtures.js";
import {
  createManagerFailedTurnReceipt,
  managerProducerQueueTaskId,
} from "./native-evidence/index.js";
import type { ManagerAuthority } from "./service.js";
import type { ManagerExecutionPorts } from "./execution-types.js";
import {
  ManagerPeerError,
  managerPeerEnvelopeDigest,
  managerPeerResourcesDigest,
} from "../manager-peer/index.js";
import {
  sealManagerPeerExecutionPacket,
  type ManagerPeerExecutionDispatch,
  type ManagerPeerTerminal,
} from "../manager-peer-execution/index.js";
import {
  TaskQueueService,
  TaskQueueStore,
  QueuedTaskContractSchema,
} from "../../../server/agent/multitask-team/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

/** Real controller, SQLite approval/graph and queue hooks; native/proof fences are explicit unit ports. */
async function fixture(multipleSteps = false) {
  const directory = await createTempDir("amble-manager-authority-", { cleanup: "manual" });
  const store = new ManagerStore(path.join(directory, "manager.sqlite"), "target");
  const queueStore = new TaskQueueStore(path.join(directory, "queue.sqlite"));
  const unexpected = () => {
    throw new Error("This admission test must not initialize, execute or interrupt a provider");
  };
  const queue = new TaskQueueService(queueStore, {
    authorize: async () => unexpected(),
    prepare: async () => unexpected(),
    subscribe: () => () => {},
    warn: () => {},
  });
  let controller: ManagerExecutionController | undefined;
  let releaseFrame = () => {};
  let releaseDependencies = () => {};
  cleanups.push(async () => {
    releaseFrame();
    releaseDependencies();
    controller?.dispose();
    await queue.dispose();
    store.close();
    if (
      path.dirname(directory) !== path.resolve(tmpdir()) ||
      !path.basename(directory).startsWith("amble-manager-authority-")
    )
      throw new Error("Unexpected fixture cleanup target");
    await removeTempDir(directory);
  });
  const manager = store.bindResolution(
    store.beginResolution(store.reserveResolution({ kind: "host" }, "owner").record),
    { agentId: "target-parent", workspaceId: "chats" },
  );
  const principal = {
    principalKey: "owner",
    principalId: "target-human",
    authorityKey: "target-grant",
    durable: true as const,
  };
  const flags = {
    principal: false,
    lease: false,
    connection: false,
    native: false,
    terminal: false,
    outer: false,
  };
  const counts = { frame: 0, dependencies: 0, dependencyCaptures: 0 };
  const actor: ManagerAuthority = {
    requestId: "target-current-admission",
    principalKey: principal.principalKey,
    durablePrincipal: principal,
    origin: "delegated",
    assertScope() {},
    async recheck() {
      this.assertCurrent();
    },
    assertCurrent() {
      if (flags.principal) throw new ManagerError("MANAGER_ACCESS_DENIED");
      if (flags.lease) throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
      if (flags.connection) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    },
  };
  const approved = proposal();
  const local = {
    ...approved.steps[0],
    hostId: "target",
    dependencyIds: ["a1"],
    dependencyFailure: "continue" as const,
  };
  const predecessor = {
    ...approved.steps[0],
    id: "a1",
    hostId: "source",
    specialistId: "source-writer",
  };
  const localSteps = multipleSteps
    ? [local, { ...local, id: "second", specialistId: "second-specialist" }]
    : [local];
  approved.steps = [predecessor, ...localSteps];
  approved.projects = [
    { ...approved.projects[0], hostId: "source" },
    { ...approved.projects[0], hostId: "target" },
  ];
  approved.reviewer.hostId = "target";
  approved.output.hostId = "target";
  approved.digest = managerDigest({ ...approved, digest: undefined });
  const sourceTask = {
    id: "source-task",
    managerId: "source-manager",
    request: "Continue after certified prerequisite failure",
    outcome: approved.outcome,
    proposal: approved,
    approved: {
      proposalRevision: 0,
      proposalDigest: approved.digest,
      approvedAt: fixtureTime,
      requestId: "human-approval",
    },
  };
  const enrollment = {
    version: 1 as const,
    sourceHostId: "source",
    sourcePin: Buffer.alloc(32, 1).toString("base64"),
    targetHostId: "target",
    targetPin: Buffer.alloc(32, 2).toString("base64"),
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
    task: sourceTask,
  };
  const binding = {
    version: 1 as const,
    grantId: "current-task-grant",
    generation: 1,
    sourceHostId: enrollment.sourceHostId,
    sourcePin: enrollment.sourcePin,
    targetHostId: enrollment.targetHostId,
    targetPin: enrollment.targetPin,
    sourceTaskId: sourceTask.id,
    sourceManagerId: sourceTask.managerId,
    proposalRevision: 0,
    proposalDigest: approved.digest,
    envelopeDigest: managerPeerEnvelopeDigest(enrollment),
    resourcesDigest: managerPeerResourcesDigest(enrollment),
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
    targetTaskId: "target-task",
  };
  const delegation = ManagerDelegationSchema.parse({
    version: 1,
    binding,
    enrollment,
    operationReservationId: "actual-association",
    revision: 1,
    projection: {
      projects: [approved.projects[1]],
      sources: [],
      sourceEvidence: [],
      manifestRevision: 0,
      steps: localSteps,
      limits: approved.limits,
    },
  });
  const value = {
    ...task(manager.id, binding.targetTaskId),
    proposal: approved,
    approved: sourceTask.approved,
    state: "queued" as const,
  };
  store.mutateTask(
    { managerId: manager.id, principalKey: "owner", requestId: "seed-target" },
    { action: "trusted-unit-association" },
    () => ({
      version: 1,
      principalKey: "owner",
      task: value,
      approvedEnvelope: approved,
      durablePrincipal: principal,
      authorityKey: principal.authorityKey,
      delegation,
    }),
  );
  const execution = managerEffectiveExecution(store.getTask(value.id, "owner")!).execution;
  type FailureInput = Parameters<typeof createManagerFailedTurnReceipt>[0];
  const receipt = createManagerFailedTurnReceipt({
    batch: { parentId: "source-parent", requestId: "source-batch" } as FailureInput["batch"],
    task: {
      id: "source-a1-queue",
      agentId: "source-a1",
      messageId: "source-a1-message",
      objective: predecessor.objective,
    } as FailureInput["task"],
    hostId: "source",
    messageId: "source-a1-message",
    turnId: "source-a1-turn",
    terminalTurnId: "source-a1-turn",
    prompt: predecessor.objective,
    conversation: { provider: "codex", nativeId: "synthetic-source-native" },
    committed: {
      epoch: "source-epoch",
      rows: [
        {
          seq: 1,
          turnId: "source-a1-turn",
          item: {
            type: "user_message",
            clientMessageId: "source-a1-message",
            text: predecessor.objective,
          },
        },
      ] as FailureInput["committed"]["rows"],
    },
  });
  // Synthetic canonical rows exercise the receipt owner; this is not native failure acceptance.
  const terminal: ManagerPeerTerminal = {
    stepId: "a1",
    execution,
    owner: {
      coreTaskId: sourceTask.id,
      proposalRevision: 0,
      proposalDigest: approved.digest,
      executionGeneration: 0,
    },
    placement: {
      hostId: "source",
      projectId: "project",
      workspaceId: "workspace",
      agentId: "source-a1",
      parentAgentId: "source-parent",
    },
    terminal: { kind: "failed", receipt },
  };
  const packet = sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
    version: 1,
    kind: "execution-dispatch",
    binding,
    association: {
      aliasTargetTaskId: value.id,
      coreTaskId: value.id,
      coreProposalRevision: 0,
      coreProposalDigest: approved.digest,
      sourceTaskId: sourceTask.id,
      sourceProposalRevision: 0,
      sourceProposalDigest: approved.digest,
      sourceEnvelopeDigest: binding.envelopeDigest,
      associationRevision: 1,
      operationReservationId: delegation.operationReservationId,
    },
    sourceTask: { ...value, id: sourceTask.id, managerId: sourceTask.managerId },
    execution,
    stepIds: localSteps.map((step) => step.id),
    dependencies: [terminal],
  });
  const queueTaskId = managerProducerQueueTaskId(value.id, 0, local.id);
  const graph = store.execution.reserve({
    taskId: value.id,
    managerId: manager.id,
    principal,
    proposalRevision: 0,
    proposalDigest: approved.digest,
    role: "producer",
    resultRevision: 0,
    parentId: manager.agentId,
    requestId: "target-graph",
    execution,
    executionDispatch: packet,
    steps: localSteps.map((step) => ({
      queueTaskId: managerProducerQueueTaskId(value.id, 0, step.id),
      specialistId: step.specialistId,
      title: step.title,
      hostId: "target",
      projectId: "project",
      workspaceId: "workspace",
      resource: step.resource,
      objective: step.objective,
      expectedOutputs: step.expectedOutputs,
      completionCriteria: step.completionCriteria,
      dependsOn: [],
      dependencyFailure: "continue",
      state: "prepared",
    })),
  });
  for (const step of localSteps) {
    store.execution.associate(graph.id, managerProducerQueueTaskId(value.id, 0, step.id), {
      availability: "available",
      placement: {
        hostId: "target",
        projectId: "project",
        workspaceId: "workspace",
        agentId: `target-worker-${step.id}`,
        parentAgentId: manager.agentId,
      },
    });
  }
  // Validate at the queue's public boundary before the protected store transaction.
  const contracts = localSteps.map((step) =>
    QueuedTaskContractSchema.parse({
      id: managerProducerQueueTaskId(value.id, 0, step.id),
      agentId: `target-worker-${step.id}`,
      objective: step.objective,
      expectedOutputs: step.expectedOutputs,
      completionCriteria: step.completionCriteria,
      dependsOn: [],
      onDependencyFailure: "continue",
      notifyOnFinish: false,
    }),
  );
  store.execution.publish(graph.id, contracts, "target-batch");
  let enterFrame = () => {};
  let frameGate: Promise<void> | undefined;
  let enterDependencies = () => {};
  let dependencyGate: Promise<void> | undefined;
  const captureIds: string[][] = [];
  const ports: ManagerExecutionPorts = {
    queue,
    restoreAuthority: async () => unexpected(),
    authorizeData: async () => {},
    stageSpecialist: async () => unexpected(),
    interrupt: async () => unexpected(),
    inspectResult: async () => unexpected(),
    qualifyReview: async () => unexpected(),
    verifyOutcome: async () => unexpected(),
    assertOutcomeCurrent: unexpected,
    delegated: {
      restoreAuthority: async () => actor,
      validate: async (_association, _task, current) => current.assertCurrent(),
      validateExecution: async (_association, _packet, current) => {
        current.assertCurrent();
        enterFrame();
        await frameGate;
        return {
          assertCurrent() {
            counts.frame++;
            current.assertCurrent();
            if (flags.native) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
          },
        };
      },
      executionDependencies: async (_association, ids, entries, current) => {
        expect(ids.every((id) => localSteps.some((step) => step.id === id))).toBe(true);
        captureIds.push([...ids]);
        expect(entries).toEqual([terminal]);
        counts.dependencyCaptures++;
        current.assertCurrent();
        enterDependencies();
        await dependencyGate;
        return {
          assertCurrent() {
            counts.dependencies++;
            current.assertCurrent();
            if (flags.terminal) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
          },
        };
      },
      dependencies: async () => unexpected(),
      validateReview: async () => unexpected(),
      inspectResult: async () => unexpected(),
      delivery: async () => unexpected(),
      interruptSuspended: async () => unexpected(),
      assertCurrent(_association, current) {
        current.assertCurrent();
      },
    },
  };
  const currentController = new ManagerExecutionController(
    store,
    ports,
    async () => unexpected(),
    async (_task, current) => current.assertCurrent(),
    async () => unexpected(),
  );
  controller = currentController;
  const outer = () => {
    if (flags.outer) throw new Error("OUTER_ADMISSION_REVOKED");
  };
  return {
    store,
    flags,
    counts,
    actor,
    value,
    graph,
    captureIds,
    authorize: async () => {
      const admission = await currentController.hooks.authorize(graph.parentId, contracts, outer);
      expect(admission).not.toBeNull();
      return admission!;
    },
    context: () =>
      currentController.hooks.prepareDispatchContext!(
        { parentId: graph.parentId, requestId: graph.requestId, queueTaskId },
        outer,
      ),
    resetCounts() {
      counts.frame = 0;
      counts.dependencies = 0;
    },
    holdFrame() {
      frameGate = new Promise<void>((resolve) => {
        releaseFrame = resolve;
      });
      return new Promise<void>((resolve) => {
        enterFrame = resolve;
      });
    },
    releaseFrame: () => releaseFrame(),
    holdDependencies() {
      dependencyGate = new Promise<void>((resolve) => {
        releaseDependencies = resolve;
      });
      return new Promise<void>((resolve) => {
        enterDependencies = resolve;
      });
    },
    releaseDependencies: () => releaseDependencies(),
  };
}

test("one queue admission checks each live frame/dependency validator once, without ancestor re-entry", async () => {
  const f = await fixture();
  const admission = await f.authorize();
  expect(admission?.actor).toEqual({ kind: "principal", principalId: "target-human" });
  expect(f.counts.dependencyCaptures).toBe(1);
  f.resetCounts();
  admission!.assertCurrent();
  expect(f.counts).toMatchObject({ frame: 1, dependencies: 1 });
  f.flags.terminal = true;
  expect(() => admission!.assertCurrent()).toThrow("MANAGER_PEER_REVOKED");
});

test("dispatch context retains failed prerequisite semantics and one live check per validator", async () => {
  const f = await fixture();
  const context = await f.context();
  expect(JSON.parse(context.text)).toEqual([
    { stepId: "a1", title: "Inspect evidence", status: "failed" },
  ]);
  expect(context.text).not.toContain("synthetic-source-native");
  expect(f.counts.dependencyCaptures).toBe(1);
  f.resetCounts();
  context.assertCurrent();
  expect(f.counts).toMatchObject({ frame: 1, dependencies: 1 });
});

test("a multi-step dispatch retains a narrower dependency capture without re-entering its frame", async () => {
  const f = await fixture(true);
  const context = await f.context();
  expect(f.captureIds).toEqual([["research", "second"], ["research"]]);
  f.resetCounts();
  context.assertCurrent();
  expect(f.counts).toMatchObject({ frame: 1, dependencies: 2 });
  f.flags.terminal = true;
  expect(() => context.assertCurrent()).toThrow("MANAGER_PEER_REVOKED");
});

test.each(["principal", "lease", "connection", "native", "outer"] as const)(
  "an issued guard still denies live %s withdrawal",
  async (kind) => {
    const f = await fixture();
    const admission = await f.authorize();
    f.flags[kind] = true;
    expect(() => admission!.assertCurrent()).toThrow();
  },
);

test.each(["cancel", "approval", "generation", "deadline"] as const)(
  "an issued guard rereads actual %s ownership",
  async (kind) => {
    const f = await fixture();
    const admission = await f.authorize();
    const before = f.store.getTask(f.value.id, "owner")!;
    if (kind === "cancel") {
      cancelTask(
        f.store,
        { action: "cancel", taskId: before.task.id, expectedRevision: before.task.revision },
        { ...f.actor, requestId: "cancel-current" },
      );
    } else if (kind === "deadline") {
      f.store.execution.startDeadline(f.graph.id, 1, Date.now() - 2000);
    } else {
      f.store.mutateTask(
        {
          managerId: before.task.managerId,
          principalKey: "owner",
          requestId: "changed-" + kind,
        },
        { kind },
        () => ({
          ...before,
          task: {
            ...before.task,
            ...(kind === "approval" ? { approved: undefined } : { executionGeneration: 1 }),
          },
          ...(kind === "generation"
            ? {
                executionPlan: {
                  version: 1 as const,
                  generation: 1,
                  proposalRevision: 0,
                  proposalDigest: before.approvedEnvelope!.digest,
                  steps: before.approvedEnvelope!.steps,
                  reason: "New actual generation",
                  previousOutputsDigest: managerDigest([]),
                  requestId: "new-plan",
                  inputDigest: managerDigest("new-plan"),
                },
              }
            : {}),
        }),
      );
    }
    expect(() => admission!.assertCurrent()).toThrow();
  },
);

test("principal revocation while frame capture awaits cannot yield a queue admission", async () => {
  const f = await fixture();
  const entered = f.holdFrame();
  const pending = f.authorize();
  await entered;
  f.flags.principal = true;
  f.releaseFrame();
  await expect(pending).rejects.toMatchObject({ code: "MANAGER_ACCESS_DENIED" });
});

test("a frame withdrawn during dependency capture cannot yield a queue admission", async () => {
  const f = await fixture();
  const entered = f.holdDependencies();
  const pending = f.authorize();
  await entered;
  f.flags.native = true;
  f.releaseDependencies();
  await expect(pending).rejects.toMatchObject({ code: "MANAGER_PEER_REVOKED" });
});

test("benign task progress never turns a live guard into cached authority", async () => {
  const f = await fixture();
  const admission = await f.authorize();
  progressTask(f.store, f.store.getTask(f.value.id, "owner")!, "status-progress", {
    state: "needs_input",
  });
  admission!.assertCurrent();
  f.flags.principal = true;
  expect(() => admission!.assertCurrent()).toThrow("MANAGER_ACCESS_DENIED");
});
