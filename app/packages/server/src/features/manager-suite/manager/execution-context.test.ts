import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { ManagerStore } from "./store.js";
import { proposeTask, approveTask, progressTask, cancelTask } from "./task-mutations.js";
import { proposal } from "./test-fixtures.js";
import { managerDigest } from "./digest.js";
import { managerEffectiveExecution, managerOutputContentDigest } from "./effective-execution.js";
import { managerProducerQueueTaskId } from "./queue-identity.js";
import { managerDependencyContext, managerExecutionDispatchPrompt } from "./dispatch-context.js";
import { managerPeerEnvelopeDigest, managerPeerResourcesDigest } from "../manager-peer/index.js";
import {
  sealManagerPeerExecutionPacket,
  type ManagerPeerExecutionDispatch,
} from "../manager-peer-execution/index.js";
import { ManagerExecutionPlanSchema } from "./execution-plan/index.js";
import { ManagerService, type ManagerAuthority } from "./service.js";
import { ManagerError } from "./errors.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let directory: string;
let stores: ManagerStore[];
const principal = {
  principalKey: "owner",
  principalId: "actual-approver",
  authorityKey: "current-authority",
  durable: true as const,
};
const authority = (requestId: string): ManagerAuthority => ({
  principalKey: "owner",
  requestId,
  origin: "user",
  durablePrincipal: principal,
  assertCurrent() {},
  assertScope() {},
  async recheck() {},
});
const open = () => {
  const store = new ManagerStore(path.join(directory, "manager.sqlite"), "host");
  stores.push(store);
  return store;
};
function metadataService(store: ManagerStore) {
  const unexpected = async () => {
    throw new Error("Metadata inspection must not allocate or initialize a conversation");
  };
  return new ManagerService({
    store,
    resolveProject: unexpected,
    allocateHost: unexpected,
    inspectManager: unexpected,
    inspectPlacement: unexpected,
    assertDeliveryCurrent: (_manager, _tasks, actor) => actor.assertCurrent(),
  });
}
beforeEach(async () => {
  directory = await createTempDir("amble-manager-context-", { cleanup: "manual" });
  stores = [];
});
afterEach(async () => {
  stores.forEach((store) => store.close());
  if (
    path.dirname(directory) !== path.resolve(tmpdir()) ||
    !path.basename(directory).startsWith("amble-manager-context-")
  )
    throw new Error("Invalid temporary target");
  await removeTempDir(directory);
});
function approved(store: ManagerStore) {
  const manager = store.bindResolution(
    store.beginResolution(store.reserveResolution({ kind: "host" }, "owner").record),
    { agentId: "anchor", workspaceId: "chats" },
  );
  const original = proposal();
  original.steps[0].hostId = "target";
  original.projects.push({ ...original.projects[0], hostId: "target" });
  const { digest: _digest, ...body } = original;
  original.digest = managerDigest(body);
  const proposed = proposeTask(
    store,
    {
      action: "propose",
      managerId: manager.id,
      request: "Exact original task",
      proposal: original,
    },
    original,
    authority("propose"),
  );
  approveTask(
    store,
    {
      action: "approve",
      taskId: proposed.id,
      expectedRevision: proposed.revision,
      proposalRevision: original.revision,
      proposalDigest: original.digest,
    },
    authority("approve"),
  );
  return store.getTask(proposed.id, "owner")!;
}
function frame(stored: ReturnType<typeof approved>): ManagerPeerExecutionDispatch {
  const task = stored.task;
  const enrollment = {
    version: 1 as const,
    sourceHostId: "host",
    sourcePin: Buffer.alloc(32, 1).toString("base64"),
    targetHostId: "target",
    targetPin: Buffer.alloc(32, 2).toString("base64"),
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
    task: {
      id: task.id,
      managerId: task.managerId,
      request: task.request,
      outcome: task.outcome,
      proposal: task.proposal,
      approved: task.approved!,
    },
  };
  const binding = {
    version: 1 as const,
    grantId: "grant",
    generation: 1,
    sourceHostId: enrollment.sourceHostId,
    sourcePin: enrollment.sourcePin,
    targetHostId: enrollment.targetHostId,
    targetPin: enrollment.targetPin,
    sourceTaskId: task.id,
    sourceManagerId: task.managerId,
    proposalRevision: task.proposal.revision,
    proposalDigest: task.proposal.digest,
    envelopeDigest: managerPeerEnvelopeDigest(enrollment),
    resourcesDigest: managerPeerResourcesDigest(enrollment),
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
    targetTaskId: "actual-associated-target",
  };
  return sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
    version: 1,
    kind: "execution-dispatch",
    binding,
    association: {
      aliasTargetTaskId: binding.targetTaskId,
      coreTaskId: binding.targetTaskId,
      coreProposalRevision: task.proposal.revision,
      coreProposalDigest: task.proposal.digest,
      sourceTaskId: task.id,
      sourceProposalRevision: task.proposal.revision,
      sourceProposalDigest: task.proposal.digest,
      sourceEnvelopeDigest: binding.envelopeDigest,
      associationRevision: 1,
      operationReservationId: "native-association-reservation",
    },
    sourceTask: task,
    execution: managerEffectiveExecution(stored).execution,
    stepIds: ["research"],
    dependencies: [],
  });
}
function reserve(store: ManagerStore, stored: ReturnType<typeof approved>) {
  return store.remote.reserve({
    taskId: stored.task.id,
    managerId: stored.task.managerId,
    principal,
    proposalRevision: stored.task.proposal.revision,
    proposalDigest: stored.task.proposal.digest,
    role: "producer",
    resultRevision: 0,
    hostId: "target",
    projectId: "project",
    workspaceId: "workspace",
    stepIds: ["research"],
    requestId: "original-dispatch",
    execution: managerEffectiveExecution(stored).execution,
  });
}

test("effective generations preserve original approval and exact historical plan through storage reopen", () => {
  const store = open(),
    stored = approved(store),
    original = structuredClone(stored.approvedEnvelope);
  const gen0 = managerEffectiveExecution(stored);
  const plan = ManagerExecutionPlanSchema.parse({
    version: 1,
    generation: 1,
    proposalRevision: original!.revision,
    proposalDigest: original!.digest,
    steps: original!.steps.map((step) =>
      Object.assign({}, step, {
        specialistId: "repair-specialist",
        objective: "Repair the cited value",
      }),
    ),
    reason: "Repair failed review",
    previousOutputsDigest: managerDigest([]),
    requestId: "repair",
    inputDigest: managerDigest("repair"),
  });
  store.mutateTask(
    { managerId: stored.task.managerId, principalKey: "owner", requestId: "native-plan" },
    { plan },
    () => ({
      ...stored,
      executionPlan: plan,
      task: { ...stored.task, executionGeneration: 1, revision: stored.task.revision + 1 },
    }),
  );
  const reopened = open(),
    current = reopened.getTask(stored.task.id, "owner")!,
    effective = managerEffectiveExecution(current);
  expect(current.approvedEnvelope).toEqual(original);
  expect(current.task.proposal).toEqual(original);
  expect(effective.steps).toEqual(plan.steps);
  expect(effective.execution.planDigest).not.toBe(gen0.execution.planDigest);
  expect(
    reopened.getExecutionPlan(
      {
        taskId: stored.task.id,
        proposalRevision: original!.revision,
        proposalDigest: original!.digest,
        generation: 1,
      },
      "owner",
    ),
  ).toEqual(plan);
  expect(() =>
    managerEffectiveExecution({ ...current, task: { ...current.task, executionGeneration: 0 } }),
  ).toThrow("MANAGER_RESULT_STALE");
  expect(() =>
    reopened.getExecutionPlan(
      {
        taskId: stored.task.id,
        proposalRevision: original!.revision,
        proposalDigest: original!.digest,
        generation: 1,
      },
      "device:other",
    ),
  ).toThrow("MANAGER_ACCESS_DENIED");
  expect(managerProducerQueueTaskId(stored.task.id, original!.revision, "research", 1)).not.toBe(
    managerProducerQueueTaskId(stored.task.id, original!.revision, "research"),
  );
});

test("execution packets and exact operations survive progress/reopen but cannot be replaced or borrowed", () => {
  const store = open(),
    stored = approved(store),
    record = reserve(store, stored),
    packet = frame(stored);
  store.remote.reserveAssociation(record.id, "associate-request", "owner");
  store.remote.prepareExecutionDispatch(record.id, packet, "owner");
  store.remote.reserveExecutionOperation(
    record.id,
    { operation: "acceptSubgraph", requestId: "proof-request", packetDigest: packet.packetDigest },
    "owner",
  );
  progressTask(store, stored, "unrelated-progress", { state: "needs_input" });
  const reopened = open();
  expect(reopened.remote.readExecutionDispatch(record.id, "owner")).toEqual(packet);
  expect(
    reopened.remote.getExecutionOperation(record.id, "proof-request", "owner")?.packetDigest,
  ).toBe(packet.packetDigest);
  expect(reopened.remote.getExecutionOperation(record.id, "never-executed", "owner")).toBeNull();
  expect(() => reopened.remote.readExecutionDispatch(record.id, "device:other")).toThrow(
    "MANAGER_ACCESS_DENIED",
  );
  const changed = sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
    ...packet,
    sourceTask: { ...packet.sourceTask, request: "Different work" },
  });
  expect(() => reopened.remote.prepareExecutionDispatch(record.id, changed, "owner")).toThrow(
    "MANAGER_RESULT_STALE",
  );
  expect(() =>
    reopened.remote.reserveExecutionOperation(
      record.id,
      {
        operation: "resumeSubgraph",
        requestId: "proof-request",
        packetDigest: packet.packetDigest,
      },
      "owner",
    ),
  ).toThrow("MANAGER_REVISION_CONFLICT");
});

test("raw content baseline ignores timestamp/file references and never treats a native failure as success", () => {
  const output = {
    id: "output",
    name: "Report",
    mimeType: "application/octet-stream",
    hostId: "host",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "producer",
    path: "report.xlsx",
    fileReference: "file-reference",
    sizeBytes: 10,
    digest: "a".repeat(64),
    revision: "file-1",
    availability: "available" as const,
  };
  expect(managerOutputContentDigest([output])).toBe(
    managerOutputContentDigest([
      { ...output, id: "new-reference", revision: "file-2", fileReference: "new-file-reference" },
    ]),
  );
  expect(managerOutputContentDigest([output])).not.toBe(
    managerOutputContentDigest([{ ...output, digest: "b".repeat(64) }]),
  );
  const text = managerDependencyContext(proposal().steps, [
    { stepId: "research", terminal: { kind: "failed" } },
  ]);
  expect(text).toContain('"status":"failed"');
  expect(text).not.toContain("nativeId");
  expect(managerExecutionDispatchPrompt("Approved objective", text)).toContain(
    "Approved objective\n\nApproved dependency observations:",
  );
});

test("captured effective execution survives progress but fences current grants and cancellation CAS", () => {
  const store = open(),
    stored = approved(store);
  const service = metadataService(store);
  let revoked = false;
  const actor = {
    ...authority("current-execution"),
    assertCurrent() {
      if (revoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
    },
  };
  try {
    const captured = service.getEffectiveExecution(stored.task.id, actor);
    progressTask(store, stored, "result-progress", {
      state: "needs_input",
      resultRevision: stored.task.resultRevision + 1,
    });
    expect(store.getTask(stored.task.id, "owner")!.task.revision).toBeGreaterThan(
      captured.task.revision,
    );
    expect(() => captured.assertCurrent()).not.toThrow();
    revoked = true;
    expect(() => captured.assertCurrent()).toThrow("MANAGER_ACCESS_DENIED");
    revoked = false;
    const current = store.getTask(stored.task.id, "owner")!;
    cancelTask(
      store,
      { action: "cancel", taskId: current.task.id, expectedRevision: current.task.revision },
      authority("cancel-exact-execution"),
    );
    expect(() => captured.assertCurrent()).toThrow("MANAGER_REVISION_CONFLICT");
    expect(() =>
      service.getEffectiveExecution(stored.task.id, {
        ...actor,
        principalKey: "device:other",
      }),
    ).toThrow("MANAGER_ACCESS_DENIED");
  } finally {
    service.dispose();
  }
});

test("proof getter binds persisted operation and original issuer across progress, then refuses cancellation", () => {
  const store = open(),
    stored = approved(store),
    record = reserve(store, stored),
    packet = frame(stored),
    service = metadataService(store);
  store.remote.prepareExecutionDispatch(record.id, packet, "owner");
  const input = {
    recordId: record.id,
    operation: "acceptSubgraph",
    requestId: "actual-operation",
    packetDigest: packet.packetDigest,
  };
  store.remote.reserveExecutionOperation(
    record.id,
    {
      operation: "acceptSubgraph",
      requestId: input.requestId,
      packetDigest: input.packetDigest,
    },
    "owner",
  );
  try {
    const proof = service.getExecutionOperationForProof(input, authority("sign-current"));
    progressTask(store, stored, "ordinary-review-progress", {
      state: "needs_input",
      resultRevision: stored.task.resultRevision + 1,
    });
    expect(() => proof.assertCurrent()).not.toThrow();
    expect(store.remote.readExecutionDispatch(record.id, "owner")).toEqual(packet);
    expect(() =>
      service.getExecutionOperationForProof(
        { ...input, requestId: "never-reserved" },
        authority("never-sign"),
      ),
    ).toThrow("MANAGER_APPROVAL_REQUIRED");
    expect(() =>
      service.getExecutionOperationForProof(input, {
        ...authority("different-owner"),
        durablePrincipal: { ...principal, principalId: "different-approver" },
      }),
    ).toThrow("MANAGER_ACCESS_DENIED");
    const current = store.getTask(stored.task.id, "owner")!;
    cancelTask(
      store,
      { action: "cancel", taskId: current.task.id, expectedRevision: current.task.revision },
      authority("cancel-persisted-operation"),
    );
    expect(() => proof.assertCurrent()).toThrow("MANAGER_REVISION_CONFLICT");
    expect(() =>
      service.getExecutionOperationForProof(input, authority("cannot-sign-cancelled")),
    ).toThrow("MANAGER_RESULT_STALE");
  } finally {
    service.dispose();
  }
});
