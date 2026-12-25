import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { ManagerStore } from "./store.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";
import { managerProducerQueueTaskId } from "./queue-identity.js";
import { ManagerDelegationSchema } from "./delegation.js";
import { managerPeerEnvelopeDigest, managerPeerResourcesDigest } from "../manager-peer/index.js";
import { TaskQueueStore } from "../../../server/agent/multitask-team/index.js";
import { proposal, task, fixtureTime } from "./test-fixtures.js";
import type { ManagerExecutionRecord } from "./execution-store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let directory: string;
let store: ManagerStore;
let queue: TaskQueueStore;
let graph: ManagerExecutionRecord;
const operation = {
  requestId: "resume-proof-request",
  reservationId: "resume-proof-reservation",
  role: "producer" as const,
  stepIds: ["research"],
};
const principal = {
  principalKey: "owner",
  principalId: "original-target-human",
  authorityKey: "target-grant",
  durable: true as const,
};
beforeEach(async () => {
  directory = await createTempDir("amble-manager-suspension-", { cleanup: "manual" });
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "target");
  queue = new TaskQueueStore(path.join(directory, "queue.sqlite"));
  const resolution = store.reserveResolution({ kind: "host" }, "owner");
  const manager = store.bindResolution(store.beginResolution(resolution.record), {
    agentId: "target-parent",
    workspaceId: "chats",
  });
  const approved = proposal();
  approved.projects[0].hostId = "target";
  approved.steps[0].hostId = "target";
  approved.reviewer.hostId = "target";
  approved.output.hostId = "target";
  approved.digest = managerDigest({ ...approved, digest: undefined });
  const sourceTask = {
    id: "source-task",
    managerId: "source-manager",
    request: "Approved original work",
    outcome: approved.outcome,
    proposal: approved,
    approved: {
      proposalRevision: 0,
      proposalDigest: approved.digest,
      approvedAt: fixtureTime,
      requestId: "source-human-approval",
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
    grantId: "task-grant",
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
    operationReservationId: "native-acceptance-reservation",
    revision: 1,
    projection: {
      projects: approved.projects,
      sources: approved.sources,
      sourceEvidence: approved.sourceEvidence,
      manifestRevision: approved.manifestRevision,
      steps: approved.steps,
      limits: approved.limits,
    },
  });
  const value = {
    ...task(manager.id, "target-task"),
    proposal: approved,
    approved: sourceTask.approved,
    state: "queued" as const,
  };
  store.mutateTask(
    { managerId: manager.id, principalKey: "owner", requestId: "original-target-association" },
    { action: "trusted-association" },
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
  const step = approved.steps[0];
  const queueTaskId = managerProducerQueueTaskId(value.id, 0, step.id);
  graph = store.execution.reserve({
    taskId: value.id,
    managerId: manager.id,
    principal,
    proposalRevision: 0,
    proposalDigest: approved.digest,
    role: "producer",
    resultRevision: 0,
    parentId: manager.agentId,
    requestId: "exact-native-queue",
    steps: [
      {
        queueTaskId,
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
        dependencyFailure: "block",
        state: "prepared",
      },
    ],
  });
  store.execution.associate(graph.id, queueTaskId, {
    availability: "available",
    placement: {
      hostId: "target",
      projectId: "project",
      workspaceId: "workspace",
      agentId: "original-worker",
      parentAgentId: manager.agentId,
    },
  });
  const contracts = [
    {
      id: queueTaskId,
      agentId: "original-worker",
      objective: step.objective,
      expectedOutputs: step.expectedOutputs,
      completionCriteria: step.completionCriteria,
      dependsOn: [],
      onDependencyFailure: "block" as const,
      notifyOnFinish: false,
    },
  ];
  store.execution.publish(graph.id, contracts);
  const batch = queue.enqueue({
    parentId: graph.parentId,
    requestId: graph.requestId,
    authorityKey: "original-queue-authority",
    tasks: contracts,
    now: 1,
  });
  graph = store.execution.publish(graph.id, contracts, batch.id);
});
afterEach(async () => {
  queue.close();
  store.close();
  if (
    path.dirname(directory) !== path.resolve(tmpdir()) ||
    !path.basename(directory).startsWith("amble-manager-suspension-")
  )
    throw new Error("Invalid temporary target");
  await removeTempDir(directory);
});
const stored = () => store.getTask(graph.taskId, "owner")!;
const batch = () => queue.get(graph.parentId, graph.requestId)!;
function cancel(prove = true) {
  const before = batch();
  const receipt = store.suspensions.reserve(graph, stored(), before)!;
  const cancelled = queue.cancel(before.parentId, before.requestId, before.revision, 2, true);
  if (prove) store.suspensions.prove(receipt.id, cancelled);
  return receipt;
}
test("durable causal cancellation proof resumes the same queue/worker/contracts once and preserves original issuer", () => {
  const receipt = cancel();
  store.close();
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "target");
  const current = store.suspensions.available(graph, stored(), batch())!;
  expect(current.id).toBe(receipt.id);
  store.suspensions.begin(current.id, graph, stored(), batch(), () => {}, operation);
  const resumed = queue.resumeWaiting({
    parentId: graph.parentId,
    requestId: graph.requestId,
    revision: batch().revision,
    authorityKey: "original-queue-authority",
    rows: current.rows,
    now: 3,
    assertCurrent() {},
  });
  store.suspensions.finish(current.id, resumed, () => {});
  expect(resumed.tasks[0].phase).toBe("queued");
  expect(resumed.tasks[0].id).toBe(graph.steps[0].queueTaskId);
  expect(resumed.tasks[0].agentId).toBe("original-worker");
  expect(resumed.tasks[0].attempts).toBe(0);
  expect(store.suspensions.get(current.id)?.state).toBe("resumed");
  expect(stored().durablePrincipal).toEqual(principal);
  expect(() =>
    store.suspensions.begin(current.id, graph, stored(), resumed, () => {}, operation),
  ).toThrow("MANAGER_EXECUTION_UNCERTAIN");
});
test("crash between reserve and own cancellation proof never infers resumability from generic cancelled metadata", () => {
  const receipt = cancel(false);
  store.close();
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "target");
  expect(store.suspensions.get(receipt.id)?.state).toBe("reserved");
  expect(store.suspensions.available(graph, stored(), batch())).toBeNull();
  expect(() =>
    store.suspensions.begin(receipt.id, graph, stored(), batch(), () => {}, operation),
  ).toThrow("MANAGER_EXECUTION_UNCERTAIN");
});
test("resuming/unknown journal remains unavailable and cannot allocate replacement or repeat eligibility", () => {
  const receipt = cancel();
  store.suspensions.begin(receipt.id, graph, stored(), batch(), () => {}, operation);
  expect(store.suspensions.available(graph, stored(), batch())).toBeNull();
  store.suspensions.uncertain(receipt.id);
  expect(store.suspensions.available(graph, stored(), batch())).toBeNull();
  expect(queue.list()).toHaveLength(1);
  expect(store.execution.list()).toHaveLength(1);
});
test.each(["initializing", "running"] as const)(
  "%s native acceptance can never acquire an unstarted suspension proof",
  (phase) => {
    const claimed = queue.claim(graph.parentId, graph.requestId, "native-owner", 2, 30000)!;
    const input = {
      parentId: graph.parentId,
      requestId: graph.requestId,
      taskId: claimed.id,
      token: claimed.lease!.token,
      now: 2,
    };
    queue.transition({
      ...input,
      update: { kind: phase === "initializing" ? "initialize" : "dispatch" },
    });
    expect(store.suspensions.reserve(graph, stored(), batch())).toBeNull();
    queue.cancel(graph.parentId, graph.requestId, batch().revision, 3, true);
    expect(batch().tasks[0].phase).toBe(phase);
  },
);
test("changed task issuer/generation and cancelled task invalidate proven rows without changing the queue", () => {
  const receipt = cancel();
  const current = stored();
  expect(() =>
    store.suspensions.begin(
      receipt.id,
      graph,
      { ...current, durablePrincipal: { ...principal, principalId: "another-human" } },
      batch(),
      () => {},
      operation,
    ),
  ).toThrow("MANAGER_APPROVAL_REQUIRED");
  expect(
    store.suspensions.available(
      graph,
      { ...current, task: { ...current.task, state: "cancelled" } },
      batch(),
    ),
  ).toBeNull();
  expect(() =>
    store.suspensions.begin(
      receipt.id,
      { ...graph, executionGeneration: 1 },
      current,
      batch(),
      () => {},
      operation,
    ),
  ).toThrow("MANAGER_APPROVAL_REQUIRED");
  expect(batch().tasks[0].phase).toBe("cancelled");
});

test("lost acknowledgement reconciliation binds the exact performed request and reservation across reopen and later completion", () => {
  const receipt = cancel();
  const before = batch();
  store.suspensions.begin(receipt.id, graph, stored(), before, () => {}, operation);
  const resumed = queue.resumeWaiting({
    parentId: graph.parentId,
    requestId: graph.requestId,
    revision: before.revision,
    authorityKey: before.authorityKey,
    rows: receipt.rows,
    now: 3,
    assertCurrent() {},
  });
  store.suspensions.finish(receipt.id, resumed, () => {});
  store.close();
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "target");
  expect(store.suspensions.wasResumed(graph, stored(), batch(), operation)).toBe(true);
  for (const other of [
    { ...operation, requestId: "never-executed-request" },
    { ...operation, reservationId: "never-executed-reservation" },
    { ...operation, stepIds: ["another-step"] },
  ])
    expect(store.suspensions.wasResumed(graph, stored(), batch(), other)).toBe(false);
  const claimed = queue.claim(graph.parentId, graph.requestId, "original-worker", 4, 30000)!;
  const input = {
    parentId: graph.parentId,
    requestId: graph.requestId,
    taskId: claimed.id,
    token: claimed.lease!.token,
    now: 5,
  };
  queue.transition({ ...input, update: { kind: "dispatch" } });
  queue.transition({
    ...input,
    update: { kind: "finish", success: true, result: "Actual native adapter result" },
  });
  expect(
    store.suspensions.wasResumed(
      graph,
      { ...stored(), task: { ...stored().task, state: "complete" } },
      batch(),
      operation,
    ),
  ).toBe(true);
  expect(
    store.suspensions.wasResumed(graph, stored(), batch(), {
      ...operation,
      requestId: "new-request",
    }),
  ).toBe(false);
  expect(queue.list()).toHaveLength(1);
  expect(batch().tasks[0].agentId).toBe("original-worker");
});

test("scope-mismatched or revoked proof cannot begin a resume or alter its causal receipt", () => {
  const receipt = cancel();
  expect(() =>
    store.suspensions.begin(receipt.id, graph, stored(), batch(), () => {}, {
      ...operation,
      stepIds: ["foreign-step"],
    }),
  ).toThrow("MANAGER_SCOPE_INVALID");
  expect(() =>
    store.suspensions.begin(
      receipt.id,
      graph,
      stored(),
      batch(),
      () => {
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      },
      operation,
    ),
  ).toThrow("MANAGER_ACCESS_DENIED");
  expect(store.suspensions.get(receipt.id)?.state).toBe("cancelled-proven");
  expect(store.suspensions.get(receipt.id)?.resumeOperation).toBeUndefined();
  expect(batch().tasks[0].phase).toBe("cancelled");
});

test("crash after queue commit before receipt commit stays uncertain and cannot infer a successful resume operation", () => {
  const receipt = cancel();
  const cancelled = batch();
  store.suspensions.begin(receipt.id, graph, stored(), cancelled, () => {}, operation);
  queue.resumeWaiting({
    parentId: graph.parentId,
    requestId: graph.requestId,
    revision: cancelled.revision,
    authorityKey: cancelled.authorityKey,
    rows: receipt.rows,
    now: 3,
    assertCurrent() {},
  });
  store.close();
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "target");
  expect(store.suspensions.get(receipt.id)?.state).toBe("resuming");
  expect(store.suspensions.available(graph, stored(), batch())).toBeNull();
  expect(store.suspensions.wasResumed(graph, stored(), batch(), operation)).toBe(false);
  expect(() =>
    store.suspensions.begin(receipt.id, graph, stored(), batch(), () => {}, operation),
  ).toThrow("MANAGER_EXECUTION_UNCERTAIN");
  expect(batch().tasks[0].phase).toBe("queued");
  expect(queue.list()).toHaveLength(1);
  expect(store.execution.list()).toHaveLength(1);
});
