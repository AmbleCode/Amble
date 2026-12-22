import { writeFile, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  ManagerStore,
  ManagerService,
  ManagerError,
  type ManagerAuthority,
  type ManagerAdaptationAdmission,
  type ManagerExecutionPlan,
  type ManagerServicePorts,
} from "./index.js";
import { TaskQueueStore, TaskQueueService } from "../../../server/agent/multitask-team/index.js";
import { proposal, placement } from "./test-fixtures.js";
import {
  createManagerReviewService,
  type ManagerReviewInspectionReceipt,
  createManagerReviewRequest,
} from "../manager-review/index.js";
import { managerDigest } from "./digest.js";
import type { ManagerExecutionRecord } from "./execution-store.js";
import type { ManagerTask, ManagerProposalEdit } from "@getpaseo/protocol/manager";
import { createManagerToolCatalog } from "./tools.js";
import type { ManagerExecutionWitness } from "./execution-store.js";
import { managerProducerQueueTaskId } from "./queue-identity.js";
import {
  createManagerFailedTurnReceipt,
  createManagerTurnWitness,
} from "./native-evidence/index.js";
import { managerEffectiveExecution, managerOutputContentDigest } from "./effective-execution.js";
import { createManagerPeerExecutionReviewContext } from "../manager-peer-execution/index.js";
import { queuedTaskPrompt } from "../../../server/agent/multitask-team/task-queue-service.js";
import { approveTask, progressTask, proposeTask } from "./task-mutations.js";
import { assertAcrossCanonicalRead, createManagerEvidence } from "../manager-host/evidence.js";
import type { ManagerExecutionController } from "./execution.js";
import type { StoredManagerTask } from "./store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let directory: string;
let store: ManagerStore;
let queue: TaskQueueService;
let service: ManagerService;
let ports: ManagerServicePorts;
let revoked: boolean;
let nativeChanged: boolean;
let managerId: string;
const principal = {
  principalKey: "owner",
  principalId: "approver-B",
  authorityKey: "current-grant-B",
  durable: true as const,
};
function authority(
  requestId = randomUUID(),
  origin: ManagerAuthority["origin"] = "user",
): ManagerAuthority {
  const assertCurrent = () => {
    if (revoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
  };
  return {
    requestId,
    principalKey: "owner",
    origin,
    durablePrincipal: principal,
    assertCurrent,
    recheck: async () => assertCurrent(),
    assertScope: () => {},
  };
}
function edit(): ManagerProposalEdit {
  const { revision: _revision, digest: _digest, ...body } = proposal();
  return body;
}
beforeEach(async () => {
  directory = await createTempDir("amble-manager-approval-", { cleanup: "manual" });
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "host");
  revoked = false;
  nativeChanged = false;
  queue = new TaskQueueService(new TaskQueueStore(path.join(directory, "queue.sqlite")), {
    authorize: async (parentId, tasks, check) => {
      const accepted = await queue.getManagerHooks()!.authorize(parentId, tasks, check);
      if (!accepted) throw new Error("unapproved graph");
      return { key: accepted.key, assertCanRun: accepted.assertCurrent };
    },
    prepare: async () => {
      throw new Error("No native provider is run by this storage/admission test.");
    },
    subscribe: () => () => {},
    warn: () => {},
  });
  ports = {
    store,
    assertDeliveryCurrent: (_manager, _tasks, actor) => actor.assertCurrent(),
    resolveProject: async (scope) => ({
      placement: { ...placement(scope.agentId), parentAgentId: null },
      availability: "available",
    }),
    allocateHost: async () => {
      throw new Error("No host allocation expected");
    },
    inspectManager: async (identity) => ({ ...identity, availability: "available" }),
    inspectPlacement: async (value) => {
      const inspection = store.execution
        .list()
        .flatMap((graph) => graph.steps)
        .find(
          (step) =>
            step.inspection?.placement.agentId === value.agentId && step.inspection.conversation,
        )?.inspection;
      return {
        placement: value,
        availability: "available",
        conversation:
          nativeChanged && inspection?.conversation
            ? { ...inspection.conversation, nativeId: "changed-actual-native-binding" }
            : inspection?.conversation,
      };
    },
    prepareProposal: vi.fn(async (_manager, value) => ({ ...value, sourceEvidence: [] })),
    execution: {
      queue,
      authorizeData: vi.fn(async () => {}),
      restoreAuthority: vi.fn(async () => authority("restore", "continuation")),
      stageSpecialist: vi.fn(async (input) => {
        const inspection = {
          placement: {
            ...placement(`staged-${input.reservationId}`),
            parentAgentId: input.parentAgentId,
          },
          availability: "available" as const,
        };
        await input.onCreated(inspection);
        return inspection;
      }),
      interrupt: vi.fn(async () => {}),
      inspectResult: vi.fn(async () => []),
      qualifyReview: vi.fn(async () => {
        throw new Error("No canonical reviewer evidence");
      }),
      verifyOutcome: vi.fn(async () => {}),
      assertOutcomeCurrent: vi.fn(async () => {}),
    },
    projectCatalog: async () => [
      {
        hostId: "host",
        projectId: "project",
        workspaceId: "workspace",
        name: "Finance",
        revision: 0,
        description: "",
        sources: [],
      },
    ],
    authorizeProjectContext: async () => {},
  };
  service = new ManagerService(ports);
  queue.setManagerHooks(service.getQueueHooks());
  managerId = (
    await service.resolve(
      { kind: "project", projectId: "project", workspaceId: "workspace", agentId: "anchor" },
      authority(),
    )
  ).id;
});
afterEach(async () => {
  service.dispose();
  await service.settled();
  queue.dispose();
  store.close();
  if (
    path.dirname(directory) !== path.resolve(tmpdir()) ||
    !path.basename(directory).startsWith("amble-manager-approval-")
  )
    throw new Error("Invalid temporary target");
  await removeTempDir(directory);
  vi.useRealTimers();
});

test("proposal and exact approval replay use durable IDs and current approver, without preapproval staging", async () => {
  const input = {
    action: "propose" as const,
    managerId,
    request: "Create the spreadsheet",
    proposal: edit(),
  };
  const first = await service.handle(input, authority("propose"));
  const again = await service.handle(input, authority("propose"));
  expect(again.tasks[0].id).toBe(first.tasks[0].id);
  expect(ports.execution!.stageSpecialist).not.toHaveBeenCalled();
  const task = first.tasks[0];
  const approval = {
    action: "approve" as const,
    taskId: task.id,
    expectedRevision: task.revision,
    proposalRevision: task.proposal.revision,
    proposalDigest: task.proposal.digest,
  };
  await service.handle(approval, authority("approve"));
  const stored = store.getTask(task.id, "owner")!;
  expect(stored.durablePrincipal).toEqual(principal);
  expect(stored.approvedEnvelope).toEqual(task.proposal);
  const execution = store.execution.list(task.id)[0];
  expect(execution.steps[0].inspection?.conversation).toBeUndefined();
  expect(execution.phase).toBe("published");
  const batch = queue.store.get(execution.parentId, execution.requestId)!;
  expect(batch.tasks[0].notifyOnFinish).toBe(false);
  const stageCount = vi.mocked(ports.execution!.stageSpecialist).mock.calls.length;
  await service.handle(approval, authority("approve"));
  expect(ports.execution!.stageSpecialist).toHaveBeenCalledTimes(stageCount);
  expect(queue.store.get(execution.parentId, execution.requestId)?.id).toBe(batch.id);
});

test("queue objective normalization precedes source preparation, human proposal identity and immutable approval", async () => {
  const draft = edit();
  draft.steps[0].objective = "  Read the selected sources\n";
  const snapshot = await service.handle(
    { action: "propose", managerId, request: "Review exact source work", proposal: draft },
    authority(),
  );
  const proposed = snapshot.tasks[0];
  expect(proposed.proposal.steps[0].objective).toBe("Read the selected sources");
  expect(vi.mocked(ports.prepareProposal!).mock.calls[0][1].steps[0].objective).toBe(
    "Read the selected sources",
  );
  const { digest, ...body } = proposed.proposal;
  expect(digest).toBe(managerDigest(body));
  await service.handle(
    {
      action: "approve",
      taskId: proposed.id,
      expectedRevision: proposed.revision,
      proposalRevision: proposed.proposal.revision,
      proposalDigest: digest,
    },
    authority(),
  );
  const stored = store.getTask(proposed.id, "owner")!;
  expect(stored.approvedEnvelope).toEqual(proposed.proposal);
  const graph = store.execution.list(proposed.id)[0];
  expect(graph.phase).toBe("published");
  expect(graph.contracts?.[0].objective).toBe(proposed.proposal.steps[0].objective);
  expect(queue.store.get(graph.parentId, graph.requestId)!.tasks[0].objective).toBe(
    proposed.proposal.steps[0].objective,
  );
});

test("legacy owner-approved whitespace objective remains unchanged and cannot dispatch without fresh proposal approval", async () => {
  const legacy = proposal();
  legacy.steps[0].objective += "\n";
  const { digest: _digest, ...body } = legacy;
  legacy.digest = managerDigest(body);
  const { digest: _legacyDigest, revision: _revision, ...draft } = legacy;
  const proposed = proposeTask(
    store,
    { action: "propose", managerId, request: "Legacy persisted approval", proposal: draft },
    legacy,
    authority("legacy-propose"),
  );
  approveTask(
    store,
    {
      action: "approve",
      taskId: proposed.id,
      expectedRevision: proposed.revision,
      proposalRevision: legacy.revision,
      proposalDigest: legacy.digest,
    },
    authority("legacy-human-approval"),
  );
  const before = store.getTask(proposed.id, "owner")!;
  await expect(service.dispatchApproved(proposed.id, authority())).rejects.toMatchObject({
    code: "MANAGER_APPROVAL_REQUIRED",
  });
  expect(store.getTask(proposed.id, "owner")).toEqual(before);
  expect(store.execution.list(proposed.id)).toEqual([]);
  expect(ports.execution!.stageSpecialist).not.toHaveBeenCalled();
});

async function newProjectFixture(loseAck = false, createRecord = true) {
  ports.allocateHost = async ({ onCreated }) => {
    const anchor = { agentId: "host-anchor", workspaceId: "chats" };
    await onCreated(anchor);
    return anchor;
  };
  managerId = (await service.resolve({ kind: "host" }, authority())).id;
  let registered = false;
  const draft = edit();
  draft.newProject = { name: "Reports", purpose: "Verified reports" };
  const planned = {
    ...draft,
    output: { ...draft.output, projectId: "reserved-project", workspaceId: "reserved-workspace" },
  };
  planned.projects = [
    ...draft.projects,
    {
      hostId: "host",
      hostName: "Computer",
      projectId: "reserved-project",
      workspaceId: "reserved-workspace",
      name: "Reports",
    },
  ];
  planned.steps = draft.steps.map((step) => ({
    ...step,
    projectId: "reserved-project",
    workspaceId: "reserved-workspace",
  }));
  planned.reviewer = {
    ...draft.reviewer,
    projectId: "reserved-project",
    workspaceId: "reserved-workspace",
  };
  ports.projects = {
    planNewProject: vi.fn(async () => ({
      proposal: planned,
      reservationId: "actual-owner-plan",
      assertCurrent: authority().assertCurrent,
    })),
    validatePlannedProject: vi.fn(async ({ proposal: selectedProposal, reservation }) => {
      if (
        reservation.reservationId !== "actual-owner-plan" ||
        selectedProposal.output.projectId !== planned.output.projectId ||
        selectedProposal.output.workspaceId !== planned.output.workspaceId
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      return { assertCurrent: authority().assertCurrent };
    }),
    createApprovedProject: vi.fn(async ({ task, approved, operationId }) => {
      expect(store.getTask(task.id, "owner")?.approvedEnvelope).toEqual(approved);
      expect(store.projects.getCreation(operationId)).toMatchObject({
        state: "creating",
        principal,
      });
      registered = createRecord;
      if (loseAck) throw new Error("Actual owner creation response lost");
      return { assertCurrent: authority().assertCurrent };
    }),
    inspectApprovedProject: vi.fn(async () =>
      registered ? { assertCurrent: authority().assertCurrent } : null,
    ),
  };
  ports.execution!.authorizeData = async ({ proposal: selectedProposal, purpose }) => {
    if (selectedProposal.newProject && purpose === "execute" && !registered)
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  };
  ports.execution!.stageSpecialist = vi.fn(async (input, actor) => {
    actor.assertCurrent();
    expect(registered).toBe(true);
    const inspection = {
      placement: {
        ...placement(`staged-${input.reservationId}`),
        projectId: input.projectId,
        workspaceId: input.workspaceId,
        parentAgentId: input.parentAgentId,
      },
      availability: "available" as const,
    };
    await input.onCreated(inspection);
    return inspection;
  });
  return { draft };
}

test("new project persists exact prospective IDs and human approval before any creation/stage, replay creates once", async () => {
  const { draft } = await newProjectFixture();
  const input = {
    action: "propose" as const,
    managerId,
    request: "Create a result project",
    proposal: draft,
  };
  const task = (await service.handle(input, authority("plan"))).tasks[0];
  await service.handle(input, authority("plan"));
  expect(ports.projects!.planNewProject).toHaveBeenCalledTimes(1);
  expect(ports.projects!.createApprovedProject).not.toHaveBeenCalled();
  expect(ports.execution!.stageSpecialist).not.toHaveBeenCalled();
  expect(task.proposal.output).toMatchObject({
    projectId: "reserved-project",
    workspaceId: "reserved-workspace",
  });
  const inputApprove = {
    action: "approve" as const,
    taskId: task.id,
    expectedRevision: task.revision,
    proposalRevision: task.proposal.revision,
    proposalDigest: task.proposal.digest,
  };
  await service.handle(inputApprove, authority("goahead"));
  await service.handle(inputApprove, authority("goahead"));
  expect(ports.projects!.createApprovedProject).toHaveBeenCalledTimes(1);
  expect(store.getTask(task.id, "owner")!.approvedEnvelope).toEqual(task.proposal);
  expect(store.projects.listCreations()[0].state).toBe("created");
});

test.each([true, false])(
  "lost project creation ACK uses exact readonly inspection, Registry exists=%s",
  async (exists) => {
    const { draft } = await newProjectFixture(true, exists);
    const task = (
      await service.handle(
        { action: "propose", managerId, request: "Create approved reports", proposal: draft },
        authority(),
      )
    ).tasks[0];
    const approval = {
      action: "approve" as const,
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    };
    await expect(service.handle(approval, authority("create-ack"))).rejects.toThrow(
      "response lost",
    );
    expect(store.projects.listCreations()[0].state).toBe("uncertain");
    expect(ports.execution!.stageSpecialist).not.toHaveBeenCalled();
    if (exists) await service.dispatchApproved(task.id, authority("inspect"));
    else
      await expect(service.dispatchApproved(task.id, authority("inspect"))).rejects.toThrow(
        "MANAGER_EXECUTION_UNCERTAIN",
      );
    expect(ports.projects!.createApprovedProject).toHaveBeenCalledTimes(1);
    expect(ports.projects!.inspectApprovedProject).toHaveBeenCalledTimes(1);
  },
);

test("project Manager cannot add a project and stale/revoked human approval never calls creation", async () => {
  const draft = { ...edit(), newProject: { name: "Reports", purpose: "Result project" } };
  await expect(
    service.handle(
      { action: "propose", managerId, request: "Create another project", proposal: draft },
      authority(),
    ),
  ).rejects.toThrow("MANAGER_SCOPE_INVALID");
  await newProjectFixture();
  const task = (
    await service.handle(
      { action: "propose", managerId, request: "Create project", proposal: draft },
      authority(),
    )
  ).tasks[0];
  const approval = {
    action: "approve" as const,
    taskId: task.id,
    expectedRevision: task.revision,
    proposalRevision: task.proposal.revision,
    proposalDigest: "a".repeat(64),
  };
  await expect(service.handle(approval, authority())).rejects.toThrow("MANAGER_REVISION_CONFLICT");
  revoked = true;
  await expect(
    service.handle({ ...approval, proposalDigest: task.proposal.digest }, authority()),
  ).rejects.toThrow("MANAGER_ACCESS_DENIED");
  expect(ports.projects!.createApprovedProject).not.toHaveBeenCalled();
});

test("restart after exact human approval but before creation journal recovers that task without allocating new IDs", async () => {
  const { draft } = await newProjectFixture();
  const task = (
    await service.handle(
      { action: "propose", managerId, request: "Create project after restart", proposal: draft },
      authority(),
    )
  ).tasks[0];
  approveTask(
    store,
    {
      action: "approve",
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    },
    authority("actual-human"),
  );
  expect(store.projects.listCreations()).toHaveLength(0);
  service.dispose();
  await service.settled();
  store.close();
  store = new ManagerStore(path.join(directory, "manager.sqlite"), "host");
  ports.store = store;
  service = new ManagerService(ports);
  queue.setManagerHooks(service.getQueueHooks());
  await service.restore();
  await service.settled();
  expect(ports.projects!.createApprovedProject).toHaveBeenCalledTimes(1);
  expect(store.projects.listCreations()[0]).toMatchObject({
    taskId: task.id,
    state: "created",
    principal,
  });
  expect(store.execution.list(task.id)).toHaveLength(1);
  await service.restore();
  expect(ports.projects!.createApprovedProject).toHaveBeenCalledTimes(1);
  expect(store.execution.list(task.id)).toHaveLength(1);
});

test.each(["cancel", "dispose"] as const)(
  "held project creation is fenced by %s before the existing owner writes",
  async (action) => {
    const { draft } = await newProjectFixture();
    const task = (
      await service.handle(
        { action: "propose", managerId, request: "Create bounded project", proposal: draft },
        authority(),
      )
    ).tasks[0];
    const originalCreate = ports.projects!.createApprovedProject;
    let reached!: () => void;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const resumed = new Promise<void>((resolve) => {
      release = resolve;
    });
    ports.projects!.createApprovedProject = async (input, actor) => {
      reached();
      await resumed;
      actor.assertCurrent();
      return originalCreate(input, actor);
    };
    const result = service.handle(
      {
        action: "approve",
        taskId: task.id,
        expectedRevision: task.revision,
        proposalRevision: task.proposal.revision,
        proposalDigest: task.proposal.digest,
      },
      authority("create"),
    );
    const denied = expect(result).rejects.toThrow(
      action === "cancel" ? "MANAGER_APPROVAL_REQUIRED" : "MANAGER_UNAVAILABLE",
    );
    await held;
    if (action === "cancel") {
      const current = store.getTask(task.id, "owner")!.task;
      await service.handle(
        { action: "cancel", taskId: task.id, expectedRevision: current.revision },
        authority("cancel-creation"),
      );
    } else service.dispose();
    release();
    await denied;
    expect(originalCreate).not.toHaveBeenCalled();
    expect(ports.execution!.stageSpecialist).not.toHaveBeenCalled();
    expect(store.projects.listCreations()[0].state).toBe("uncertain");
  },
);

test("held adaptation revalidates actual approving grants, leaves its immutable task and unrelated task intact", async () => {
  const task = await approve();
  const unrelated = await approve();
  await service.settled();
  const graph = store.execution.list(task.id)[0];
  const batch = queue.store.get(graph.parentId, graph.requestId)!;
  queue.cancelWaiting(batch.parentId, batch.requestId, batch.revision);
  await service.settled();
  const current = store.getTask(task.id, "owner")!;
  const other = store.getTask(unrelated.id, "owner")!;
  let reached!: () => void;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const resumed = new Promise<void>((resolve) => {
    release = resolve;
  });
  ports.execution!.adaptation = {
    validate: async (_input, actor) => {
      reached();
      await resumed;
      return { assertCurrent: actor.assertCurrent, assertAppliedCurrent: actor.assertCurrent };
    },
  };
  const repair = service.adaptApproved(
    {
      taskId: task.id,
      expectedRevision: current.task.revision,
      expectedGeneration: 0,
      reason: "Retry bounded original work",
      steps: current.task.proposal.steps,
    },
    authority("held-repair", "coordinator"),
  );
  const denial = expect(repair).rejects.toThrow("MANAGER_ACCESS_DENIED");
  await held;
  revoked = true;
  release();
  await denial;
  expect(store.getTask(task.id, "owner")).toEqual(current);
  expect(store.getTask(unrelated.id, "owner")).toEqual(other);
});

function installedPlanFixtureGuard(
  task: ManagerTask,
  plan: ManagerExecutionPlan,
  actor: ManagerAuthority,
  original: StoredManagerTask,
) {
  const captured = service.getEffectiveExecution(task.id, actor);
  const assertCurrent = () => {
    actor.signal?.throwIfAborted();
    actor.assertCurrent();
    const manager = store.requireManager(task.managerId, actor.principalKey).identity;
    actor.assertScope(manager.scope);
    captured.assertCurrent();
    const actual = store.getTask(task.id, actor.principalKey);
    if (
      actor.principalKey !== original.principalKey ||
      managerDigest(actor.durablePrincipal) !== managerDigest(original.durablePrincipal) ||
      managerDigest(actual?.durablePrincipal) !== managerDigest(original.durablePrincipal)
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    if (
      !actual ||
      task.id !== original.task.id ||
      managerDigest(actual.task) !== managerDigest(task) ||
      managerDigest(actual.executionPlan) !== managerDigest(plan) ||
      managerDigest(captured.plan) !== managerDigest(plan) ||
      captured.execution.generation !== plan.generation ||
      managerDigest(managerEffectiveExecution(actual).execution) !==
        managerDigest(captured.execution) ||
      managerDigest(actual.approvedEnvelope) !== managerDigest(original.approvedEnvelope) ||
      actual.authorityKey !== original.authorityKey ||
      managerDigest([
        actual.task.managerId,
        actual.task.request,
        actual.task.outcome,
        actual.task.proposal,
        actual.task.approved,
      ]) !==
        managerDigest([
          original.task.managerId,
          original.task.request,
          original.task.outcome,
          original.task.proposal,
          original.task.approved,
        ])
    )
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    actor.assertCurrent();
  };
  assertCurrent();
  return {
    assertCurrent,
    assertAppliedCurrent() {
      throw new ManagerError("MANAGER_UNAVAILABLE");
    },
  };
}

test("bounded adaptation retains human envelope, uses new queue generation, rejects scope/resources/active work and replay duplication", async () => {
  const phases: string[] = [];
  let issued: ManagerAdaptationAdmission | undefined;
  let originalTask: ManagerTask | undefined;
  ports.execution!.adaptation = {
    validate: vi.fn(async ({ task, plan, admission }, actor) => {
      if (!admission) return installedPlanFixtureGuard(task, plan, actor, original);
      issued = admission;
      originalTask = task;
      const before = store.getTask(task.id, "owner")!;
      expect(service.assertAdaptationMetadataCurrent(admission, task)).toBe("before");
      expect(() => service.assertAdaptationMetadataCurrent({ ...admission }, task)).toThrow(
        "MANAGER_EXECUTION_UNCERTAIN",
      );
      expect(() =>
        service.assertAdaptationMetadataCurrent(admission, { ...task, id: "another-task" }),
      ).toThrow("MANAGER_EXECUTION_UNCERTAIN");
      expect(() =>
        service.assertAdaptationMetadataCurrent(admission, { ...task, request: "Changed work" }),
      ).toThrow("MANAGER_REVISION_CONFLICT");
      const foreign = new ManagerService(ports);
      try {
        expect(() => foreign.assertAdaptationMetadataCurrent(admission, task)).toThrow(
          "MANAGER_EXECUTION_UNCERTAIN",
        );
      } finally {
        foreign.dispose();
      }
      const successor = {
        ...before,
        executionPlan: plan,
        repairContentDigest: managerOutputContentDigest(task.deliverables),
        task: {
          ...task,
          executionGeneration: plan.generation,
          revision: task.revision + 1,
          resultRevision: task.resultRevision + 1,
          state: "queued" as const,
          queue: undefined,
          review: undefined,
          failure: undefined,
          updatedAt: new Date().toISOString(),
        },
      };
      expect(() => admission.assertAppliedCurrent(successor)).toThrow(
        "MANAGER_EXECUTION_UNCERTAIN",
      );
      expect(service.assertAdaptationMetadataCurrent(admission, task)).toBe("before");
      const captured = service.getEffectiveExecution(task.id, actor);
      return {
        assertCurrent() {
          actor.assertCurrent();
          captured.assertCurrent();
          expect(service.assertAdaptationMetadataCurrent(admission, task)).toBe("before");
          expect(store.getTask(task.id, "owner")!.task).toEqual(task);
          if (captured.execution.generation !== plan.generation) phases.push("before");
        },
        assertAppliedCurrent() {
          actor.assertCurrent();
          // Ordinary operation guards must continue to reject their retired generation.
          expect(() => captured.assertCurrent()).toThrow("MANAGER_REVISION_CONFLICT");
          const actual = store.getTask(task.id, "owner")!;
          expect(service.assertAdaptationMetadataCurrent(admission, actual.task)).toBe("applied");
          expect(() => service.assertAdaptationMetadataCurrent(admission, task)).toThrow(
            "MANAGER_REVISION_CONFLICT",
          );
          expect(() =>
            admission.assertAppliedCurrent({
              ...actual,
              task: { ...actual.task, request: "Second different successor" },
            }),
          ).toThrow("MANAGER_REVISION_CONFLICT");
          expect(actual.executionPlan).toEqual(plan);
          expect(actual.approvedEnvelope).toEqual(captured.approvedEnvelope);
          expect(actual.durablePrincipal).toEqual(principal);
          expect(actual.task).toEqual({
            ...task,
            executionGeneration: plan.generation,
            revision: task.revision + 1,
            resultRevision: task.resultRevision + 1,
            state: "queued",
            queue: undefined,
            review: undefined,
            failure: undefined,
            updatedAt: expect.any(String),
          });
          expect(Number.isFinite(Date.parse(actual.task.updatedAt))).toBe(true);
          phases.push("after");
        },
      };
    }),
  };
  const approved = await approve();
  await service.settled();
  const original = store.getTask(approved.id, "owner")!;
  const producer = store.execution.list(approved.id)[0];
  const input = {
    taskId: approved.id,
    expectedRevision: approved.revision,
    expectedGeneration: 0,
    reason: "Correct missing citations",
    steps: approved.proposal.steps.map((step) => ({
      ...step,
      objective: "Correct all missing citations using only the approved sources",
      specialistId: "repair-specialist",
    })),
  };
  await expect(
    service.adaptApproved(input, authority("active-repair", "coordinator")),
  ).rejects.toThrow("MANAGER_EXECUTION_UNCERTAIN");
  // The queue owner commits a terminal failure. No successful native witness is invented.
  const claimed = queue.store.claim(
    producer.parentId,
    producer.requestId,
    "failed-lease",
    Date.now(),
    30_000,
  )!;
  const transition = {
    parentId: producer.parentId,
    requestId: producer.requestId,
    taskId: claimed.id,
    token: claimed.lease!.token,
    now: Date.now(),
  };
  queue.store.transition({ ...transition, update: { kind: "initialize" } });
  queue.store.transition({ ...transition, update: { kind: "dispatch" } });
  queue.store.transition({ ...transition, update: { kind: "finish", success: false } });
  const current = store.getTask(approved.id, "owner")!;
  input.expectedRevision = current.task.revision;
  await expect(
    service.adaptApproved(
      {
        ...input,
        steps: input.steps.map((step) => ({
          ...step,
          resource: { ...step.resource, model: "unapproved-model" },
        })),
      },
      authority("expand", "coordinator"),
    ),
  ).rejects.toThrow("MANAGER_APPROVAL_REQUIRED");
  const catalog = createManagerToolCatalog(
    {
      service,
      assertCallerCurrent: () => undefined,
      resolveCaller: async (_caller, requestId) => ({
        managerId,
        authority: authority(requestId, "coordinator"),
      }),
    },
    "anchor",
  );
  const snapshot = vi
    .spyOn(service, "snapshot")
    .mockRejectedValueOnce(new ManagerError("MANAGER_REVISION_CONFLICT"));
  try {
    const result = await catalog.executeTool("manager_repair_task", {
      requestId: "repair",
      adaptation: input,
    });
    expect(result.structuredContent).toEqual({
      status: "accepted",
      taskId: approved.id,
      executionGeneration: 1,
      snapshot: "changed",
    });
    expect(snapshot).toHaveBeenCalledOnce();
  } finally {
    snapshot.mockRestore();
  }
  await service.adaptApproved(input, authority("repair", "coordinator"));
  expect(phases).toEqual(["before", "after"]);
  expect(() => service.assertAdaptationMetadataCurrent(issued!, originalTask!)).toThrow(
    "MANAGER_EXECUTION_UNCERTAIN",
  );
  const repaired = store.getTask(approved.id, "owner")!;
  expect(repaired.task.proposal).toEqual(original.task.proposal);
  expect(repaired.task.approved).toEqual(original.task.approved);
  expect(repaired.durablePrincipal).toEqual(principal);
  expect(repaired.executionPlan?.generation).toBe(1);
  const graphs = store.execution.list(approved.id);
  expect(graphs).toHaveLength(2);
  const adapted = graphs.find((graph) => graph.executionGeneration === 1)!;
  expect(adapted.steps[0].queueTaskId).toBe(
    managerProducerQueueTaskId(approved.id, approved.proposal.revision, "research", 1),
  );
  expect(adapted.steps[0].queueTaskId).not.toBe(producer.steps[0].queueTaskId);
  await expect(
    service.getQueueHooks()!.authorize(producer.parentId, producer.contracts!, () => {}),
  ).rejects.toThrow("MANAGER_APPROVAL_REQUIRED");
});

test("adaptation without the required native post guard is unavailable before mutation", async () => {
  const task = await approve();
  await service.settled();
  const graph = store.execution.list(task.id)[0];
  const batch = queue.store.get(graph.parentId, graph.requestId)!;
  queue.cancelWaiting(batch.parentId, batch.requestId, batch.revision);
  await service.settled();
  const before = store.getTask(task.id, "owner")!;
  ports.execution!.adaptation = {
    validate: async (_input, actor) => {
      const guard = {
        assertCurrent: actor.assertCurrent,
        assertAppliedCurrent: actor.assertCurrent,
      };
      Reflect.deleteProperty(guard, "assertAppliedCurrent");
      return guard;
    },
  };
  const mutate = vi.spyOn(store, "mutateTask");
  await expect(
    service.adaptApproved(
      {
        taskId: task.id,
        expectedRevision: before.task.revision,
        expectedGeneration: 0,
        reason: "Repair within the original approval",
        steps: task.proposal.steps,
      },
      authority("missing-post", "coordinator"),
    ),
  ).rejects.toThrow("MANAGER_UNAVAILABLE");
  expect(mutate).not.toHaveBeenCalled();
  expect(store.getTask(task.id, "owner")).toEqual(before);
  expect(store.execution.list(task.id)).toEqual([graph]);
  mutate.mockRestore();
});

test("committed adaptation cannot reuse its applied metadata proof while the same real claim work remains held", async () => {
  const task = await approve();
  await service.settled();
  const graph = store.execution.list(task.id)[0];
  const batch = queue.store.get(graph.parentId, graph.requestId)!;
  queue.cancelWaiting(batch.parentId, batch.requestId, batch.revision);
  await service.settled();
  const before = store.getTask(task.id, "owner")!;
  const actor = authority("window-original-approver", "continuation");
  const ordinary = service.getEffectiveExecution(task.id, actor);
  const controller = Reflect.get(service, "execution") as ManagerExecutionController;
  const originalAdmission = controller.withAdaptationAdmission.bind(controller);
  let issued: ManagerAdaptationAdmission | undefined;
  let reached!: () => void;
  let release!: () => void;
  const committed = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const holdWork = async <T>(
    stored: StoredManagerTask,
    initiator: ManagerAuthority,
    restored: ManagerAuthority,
    work: (admission: ManagerAdaptationAdmission) => Promise<T>,
  ): Promise<T> =>
    originalAdmission(stored, initiator, restored, async (admission) => {
      issued = admission;
      const result = await work(admission);
      // The real Store transaction has committed; the actual owning async work is still active.
      reached();
      await held;
      return result;
    });
  const admissionSpy = vi.spyOn(controller, "withAdaptationAdmission").mockImplementation(holdWork);
  const post = vi.fn(() => {
    const successor = store.getTask(task.id, "owner")!.task;
    expect(service.assertAdaptationMetadataCurrent(issued!, successor)).toBe("applied");
    expect(ordinary.assertCurrent).toThrow("MANAGER_REVISION_CONFLICT");
  });
  ports.execution!.restoreAuthority = async () => actor;
  ports.execution!.adaptation = {
    validate: async ({ task: original, plan, admission }, restored) => {
      if (!admission) return installedPlanFixtureGuard(original, plan, restored, before);
      expect(service.assertAdaptationMetadataCurrent(admission!, original)).toBe("before");
      return { assertCurrent: ordinary.assertCurrent, assertAppliedCurrent: post };
    },
  };
  const stageCalls = vi.mocked(ports.execution!.stageSpecialist).mock.calls.length;
  const repair = service.adaptApproved(
    {
      taskId: task.id,
      expectedRevision: before.task.revision,
      expectedGeneration: 0,
      reason: "Restrict the native post proof to its actual metadata callback",
      steps: task.proposal.steps,
    },
    authority("applied-window", "coordinator"),
  );
  try {
    await Promise.race([committed, repair]);
    const successor = store.getTask(task.id, "owner")!;
    expect(successor.executionPlan?.generation).toBe(1);
    expect(post).toHaveBeenCalledTimes(1);
    expect(() => service.assertAdaptationMetadataCurrent(issued!, successor.task)).toThrow(
      "MANAGER_EXECUTION_UNCERTAIN",
    );
    expect(() => service.assertAdaptationMetadataCurrent({ ...issued! }, successor.task)).toThrow(
      "MANAGER_EXECUTION_UNCERTAIN",
    );
    expect(() => issued!.assertAppliedCurrent(successor)).toThrow("MANAGER_EXECUTION_UNCERTAIN");
    expect(issued!.assertCurrent).toThrow("MANAGER_EXECUTION_UNCERTAIN");
    expect(ordinary.assertCurrent).toThrow("MANAGER_REVISION_CONFLICT");
    expect(vi.mocked(ports.execution!.stageSpecialist).mock.calls).toHaveLength(stageCalls);
  } finally {
    release();
    await repair;
    admissionSpy.mockRestore();
  }
  const successor = store.getTask(task.id, "owner")!.task;
  expect(() => service.assertAdaptationMetadataCurrent(issued!, successor)).toThrow(
    "MANAGER_EXECUTION_UNCERTAIN",
  );
});

test("a thenable applied-fence callback denies and rolls back rather than retaining an asynchronous proof window", async () => {
  const task = await approve();
  await service.settled();
  const graph = store.execution.list(task.id)[0];
  const batch = queue.store.get(graph.parentId, graph.requestId)!;
  queue.cancelWaiting(batch.parentId, batch.requestId, batch.revision);
  await service.settled();
  const before = store.getTask(task.id, "owner")!;
  const managerBefore = store.getManager(managerId);
  const controller = Reflect.get(service, "execution") as ManagerExecutionController;
  const actualFence = controller.withAppliedAdaptationFence.bind(controller);
  let issued: ManagerAdaptationAdmission | undefined;
  let provisional: ManagerTask | undefined;
  let release!: () => void;
  const late = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fence = vi
    .spyOn(controller, "withAppliedAdaptationFence")
    .mockImplementation((admission, successor, work) =>
      actualFence(admission, successor, () => {
        issued = admission;
        provisional = successor.task;
        work();
        return late;
      }),
    );
  ports.execution!.adaptation = {
    validate: async ({ task: original, admission }, actor) => ({
      assertCurrent() {
        actor.assertCurrent();
        expect(service.assertAdaptationMetadataCurrent(admission!, original)).toBe("before");
      },
      assertAppliedCurrent() {
        actor.assertCurrent();
        expect(service.assertAdaptationMetadataCurrent(admission!, provisional!)).toBe("applied");
      },
    }),
  };
  try {
    await expect(
      service.adaptApproved(
        {
          taskId: task.id,
          expectedRevision: before.task.revision,
          expectedGeneration: 0,
          reason: "A metadata fence has no async native authority lifetime",
          steps: task.proposal.steps,
        },
        authority("thenable-applied-window", "coordinator"),
      ),
    ).rejects.toThrow("MANAGER_UNAVAILABLE");
    expect(fence).toHaveBeenCalledTimes(1);
    expect(store.getTask(task.id, "owner")).toEqual(before);
    expect(store.getManager(managerId)).toEqual(managerBefore);
    expect(() => service.assertAdaptationMetadataCurrent(issued!, provisional!)).toThrow(
      "MANAGER_EXECUTION_UNCERTAIN",
    );
    expect(store.execution.list(task.id)).toEqual([graph]);
  } finally {
    release();
    fence.mockRestore();
  }
});

test.each([
  "initiator-revoked",
  "approver-revoked",
  "task-tampered",
  "result-tampered",
  "generation-tampered",
  "plan-tampered",
  "envelope-tampered",
  "approver-tampered",
] as const)(
  "adaptation %s after provisional write rolls back its CAS and replay",
  async (change) => {
    const task = await approve();
    const unrelated = await approve();
    await service.settled();
    const graph = store.execution.list(task.id)[0];
    const batch = queue.store.get(graph.parentId, graph.requestId)!;
    queue.cancelWaiting(batch.parentId, batch.requestId, batch.revision);
    await service.settled();
    const before = store.getTask(task.id, "owner")!;
    const other = store.getTask(unrelated.id, "owner")!;
    const managerBefore = store.getManager(managerId);
    let initiatorRevoked = false;
    let approverRevoked = false;
    const coordinator = authority("post-rollback", "coordinator");
    coordinator.assertCurrent = () => {
      if (initiatorRevoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
    };
    const actor = authority("original-approver", "continuation");
    actor.assertCurrent = () => {
      if (approverRevoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
    };
    ports.execution!.restoreAuthority = async () => actor;
    const post = vi.fn(() => {
      expect(store.getTask(task.id, "owner")!.task.executionGeneration).toBe(1);
      if (change === "initiator-revoked") initiatorRevoked = true;
      if (change === "approver-revoked") approverRevoked = true;
    });
    ports.execution!.adaptation = {
      validate: async () => {
        const captured = service.getEffectiveExecution(task.id, actor);
        return { assertCurrent: captured.assertCurrent, assertAppliedCurrent: post };
      },
    };
    const originalMutation = store.mutateTask.bind(store);
    const mutation = vi.spyOn(store, "mutateTask").mockImplementation((input, operation, apply) =>
      originalMutation(input, operation, () => {
        const record = apply();
        // Fault injection writes a real variant through the normal metadata transaction.
        if (change === "task-tampered")
          return { ...record, task: { ...record.task, request: "Changed request" } };
        if (change === "result-tampered")
          return {
            ...record,
            task: { ...record.task, resultRevision: record.task.resultRevision + 1 },
          };
        if (change === "generation-tampered")
          return { ...record, task: { ...record.task, executionGeneration: 2 } };
        if (change === "plan-tampered")
          return { ...record, executionPlan: { ...record.executionPlan!, reason: "Changed plan" } };
        if (change === "envelope-tampered")
          return {
            ...record,
            approvedEnvelope: { ...record.approvedEnvelope!, title: "Changed approval" },
          };
        if (change === "approver-tampered")
          return {
            ...record,
            durablePrincipal: { ...record.durablePrincipal!, authorityKey: "another-grant" },
          };
        return record;
      }),
    );
    const input = {
      taskId: task.id,
      expectedRevision: before.task.revision,
      expectedGeneration: 0,
      reason: "Repair within original scope",
      steps: task.proposal.steps,
    };
    await expect(service.adaptApproved(input, coordinator)).rejects.toThrow(
      change.endsWith("revoked") ? "MANAGER_ACCESS_DENIED" : "MANAGER_REVISION_CONFLICT",
    );
    expect(post).toHaveBeenCalledTimes(change.endsWith("revoked") ? 1 : 0);
    expect(store.getTask(task.id, "owner")).toEqual(before);
    expect(store.getTask(unrelated.id, "owner")).toEqual(other);
    expect(store.getManager(managerId)).toEqual(managerBefore);
    expect(store.execution.list(task.id)).toEqual([graph]);
    expect(() =>
      store.getExecutionPlan(
        {
          taskId: task.id,
          proposalRevision: task.proposal.revision,
          proposalDigest: task.proposal.digest,
          generation: 1,
        },
        "owner",
      ),
    ).toThrow("MANAGER_RESULT_STALE");
    mutation.mockRestore();
    initiatorRevoked = false;
    approverRevoked = false;
    post.mockImplementation(() => {
      actor.assertCurrent();
      coordinator.assertCurrent();
    });
    await service.adaptApproved(input, coordinator);
    expect(store.getTask(task.id, "owner")!.executionPlan?.generation).toBe(1);
  },
);

async function admissionReview(verdict: "needs_rework" | "passed" = "needs_rework") {
  const file = path.join(directory, "admission.md");
  await writeFile(file, "Actual report requiring correction");
  const bytes = readFileSync(file);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const body = edit();
  body.output.path = "admission.md";
  body.steps[0].expectedOutputs = ["admission.md"];
  ports.execution!.inspectResult = async (task) => [
    {
      id: "admission-output",
      name: "admission.md",
      mimeType: "text/markdown",
      hostId: "host",
      projectId: "project",
      workspaceId: "workspace",
      agentId: store.execution.list(task.id).find((row) => row.role === "producer")!.steps[0]
        .inspection!.placement.agentId,
      path: "admission.md",
      fileReference: "scope/admission.md",
      revision: digest,
      digest,
      sizeBytes: bytes.length,
      availability: "available",
    },
  ];
  const reader = createManagerReviewService({
    inspectAgent: async () => undefined,
    readDeliverable: async () => ({ bytes: readFileSync(file), revision: digest }),
    revalidateSources: async () => [],
    readReviewEvidence: async () => undefined,
    assertEvidenceCurrent: async () => {
      throw new Error("Native verdict qualification is outside this metadata test");
    },
    assertInspectionCurrent: () => {
      if (createHash("sha256").update(readFileSync(file)).digest("hex") !== digest)
        throw new ManagerError("MANAGER_RESULT_STALE");
    },
  });
  ports.execution!.prepareReviewObjective = (task, attempt, actor) =>
    reader.prepareReview(task, attempt, actor);
  ports.execution!.assertInspectionCurrent = (task, receipt, actor) => {
    actor.assertCurrent();
    if (
      receipt.taskId !== task.id ||
      receipt.resultRevision !== task.resultRevision ||
      receipt.outputs.some(
        (output) =>
          output.deliverable.digest !==
          createHash("sha256").update(readFileSync(file)).digest("hex"),
      )
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
  };
  ports.execution!.qualifyReview = async ({ task, queueTask }) => {
    const witness = store.getExecutionWitness(queueTask.id, queueTask.messageId!, "owner")!;
    return {
      attemptId: queueTask.id,
      resultRevision: task.resultRevision,
      status: verdict,
      turnId: witness.turnId,
      itemId: witness.assistant.itemId,
      evidenceDigest: managerDigest(witness),
      outputDigests: task.deliverables.map((item) => item.digest),
      summary: "Synthetic canonical owner fixture; verdict leaf is checked separately",
    };
  };
  const task = await approve(body);
  await service.settled();
  finishGraph(store.execution.list(task.id)[0], true);
  await service.settled();
  const reviewer = store.execution.list(task.id).find((row) => row.role === "reviewer")!;
  const controller = Reflect.get(service, "execution") as ManagerExecutionController;
  return { task, reviewer, reader, controller, file };
}

async function holdNegativeReviewBeforeProgress() {
  const fixture = await admissionReview();
  finishGraph(fixture.reviewer, true);
  await service.settled();
  const current = store.getTask(fixture.task.id, "owner")!;
  expect(current.task.review?.status).toBe("needs_rework");
  let reached!: () => void;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const validate = Reflect.get(fixture.controller, "validate") as (
    task: ManagerTask,
    actor: ManagerAuthority,
  ) => Promise<void>;
  const qualify = ports.execution!.qualifyReview;
  let qualified = false;
  let once = true;
  ports.execution!.qualifyReview = async (input) => {
    const actual = await qualify(input);
    qualified = true;
    return actual;
  };
  // Hold the real old-negative tail after actual validation, before its awaited progress boundary.
  Reflect.set(
    fixture.controller,
    "validate",
    async (task: ManagerTask, actor: ManagerAuthority) => {
      await validate(task, actor);
      if (qualified && once) {
        once = false;
        reached();
        await released;
      }
    },
  );
  service
    .getQueueHooks()!
    .onTransition(queue.store.get(fixture.reviewer.parentId, fixture.reviewer.requestId)!);
  await held;
  ports.execution!.adaptation = {
    validate: async (_input, actor) => ({
      assertCurrent: actor.assertCurrent,
      assertAppliedCurrent: actor.assertCurrent,
    }),
  };
  return { ...fixture, current, release };
}

test("execution observation refresh pins genuine local queue receipts and refuses issuer or task rebasing", async () => {
  const f = await admissionReview();
  try {
    finishGraph(f.reviewer, true);
    await service.settled();
    const original = store.getTask(f.task.id, "owner")!;
    const actor = authority("local-observation", "continuation");
    const mutate = vi.spyOn(store, "mutateTask");
    const observe = vi.spyOn(store.remote, "observe");
    const captured = await service.readExecutionObservations(original.task, actor);
    expect(captured.task).toEqual(original.task);
    expect(captured.producerTerminals).toEqual(
      original.task.proposal.steps.map((step) =>
        service.getProducerTerminal(original.task.id, step.id, actor),
      ),
    );
    captured.assertCurrent();
    expect(await service.readExecutionObservations(original.task, actor, captured)).toBe(captured);
    expect(mutate).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
    await expect(
      service.readExecutionObservations(original.task, {
        ...actor,
        durablePrincipal: { ...actor.durablePrincipal!, principalId: "another-owner" },
      }),
    ).rejects.toThrow("MANAGER_ACCESS_DENIED");
    const changed = store.saveTask({
      managerId,
      principalKey: "owner",
      requestId: "observation-result-change",
      expectedRevision: original.task.revision,
      task: { ...original.task, resultRevision: original.task.resultRevision + 1 },
    });
    await expect(service.readExecutionObservations(changed, actor, captured)).rejects.toThrow(
      "MANAGER_REVISION_CONFLICT",
    );
    expect(captured.assertCurrent).toThrow("MANAGER_RESULT_STALE");
    expect(ports.execution!.verifyOutcome).not.toHaveBeenCalled();
  } finally {
    f.reader.close();
    await f.reader.settled();
  }
});

function repairNegativeTask(task: ManagerTask) {
  return service.adaptApproved(
    {
      taskId: task.id,
      expectedRevision: task.revision,
      expectedGeneration: task.executionGeneration ?? 0,
      reason: "Repair the exact recorded negative result",
      steps: task.proposal.steps.map((step) => ({ ...step, specialistId: "repair-specialist" })),
    },
    authority("reserved-old-negative-repair", "coordinator"),
  );
}

test("reserved old negative progress abstains normally after held validation without diagnostic or revision churn", async () => {
  const f = await holdNegativeReviewBeforeProgress();
  const fence = ports.execution!.assertInspectionCurrent!;
  let fenced = 0;
  let successor: ManagerTask | undefined;
  const validate = ports.execution!.adaptation!.validate;
  ports.execution!.adaptation!.validate = async (...args) => {
    const guard = await validate(...args);
    return {
      ...guard,
      assertAppliedCurrent() {
        guard.assertAppliedCurrent();
        successor = store.getTask(f.task.id, "owner")!.task;
        expect(successor.revision).toBe(f.current.task.revision + 1);
        expect(successor.resultRevision).toBe(f.current.task.resultRevision + 1);
        expect(successor.state).toBe("queued");
        expect(successor.failure).toBeUndefined();
      },
    };
  };
  ports.execution!.assertInspectionCurrent = (task, receipt, actor) => {
    expect(store.getTask(task.id, "owner")).toEqual(f.current);
    expect(receipt).toEqual(f.reviewer.inspectionReceipt);
    expect(actor.durablePrincipal).toEqual(f.current.durablePrincipal);
    fenced++;
    fence(task, receipt, actor);
  };
  try {
    const stageCalls = vi.mocked(ports.execution!.stageSpecialist).mock.calls.length;
    const repairing = repairNegativeTask(f.current.task);
    await vi.waitFor(() => expect(Reflect.get(f.controller, "adaptationClaims").size).toBe(1));
    expect(store.getTask(f.task.id, "owner")).toEqual(f.current);
    expect(vi.mocked(ports.execution!.stageSpecialist).mock.calls).toHaveLength(stageCalls);
    f.release();
    await repairing;
    expect(fenced).toBe(1);
    const after = store.getTask(f.task.id, "owner")!;
    expect(after.executionPlan?.generation).toBe(1);
    expect(successor).toBeDefined();
    expect(after.task.resultRevision).toBe(f.current.task.resultRevision + 1);
    expect(after.task.failure).toBeUndefined();
  } finally {
    f.release();
    f.reader.close();
    await f.reader.settled();
  }
});

test.each(["bytes", "native", "actor", "work", "missing-fence", "final-bytes"] as const)(
  "reserved old negative progress cannot abstain through %s changes",
  async (change) => {
    const f = await holdNegativeReviewBeforeProgress();
    try {
      const repairing = repairNegativeTask(f.current.task);
      const denied = expect(repairing).rejects.toBeInstanceOf(ManagerError);
      await vi.waitFor(() => expect(Reflect.get(f.controller, "adaptationClaims").size).toBe(1));
      if (change === "bytes") await writeFile(f.file, "Actual changed saved report");
      if (change === "actor") revoked = true;
      if (change === "work")
        store.saveTask({
          managerId,
          principalKey: "owner",
          requestId: "actual-result-change",
          task: { ...f.current.task, resultRevision: f.current.task.resultRevision + 1 },
          expectedRevision: f.current.task.revision,
        });
      if (change === "missing-fence") delete ports.execution!.assertInspectionCurrent;
      if (change === "native") {
        nativeChanged = true;
      }
      if (change === "final-bytes") {
        const prepare = ports.execution!.prepareReviewObjective!;
        ports.execution!.prepareReviewObjective = async (...args) => {
          const actual = await prepare(...args);
          await writeFile(
            f.file,
            "Replaced after actual byte preparation, before final native fence",
          );
          return actual;
        };
      }
      f.release();
      await denied;
      expect(store.getTask(f.task.id, "owner")!.executionPlan).toBeUndefined();
      expect(ports.execution!.verifyOutcome).not.toHaveBeenCalled();
      if (change === "missing-fence")
        expect(store.getTask(f.task.id, "owner")!.task.failure?.code).toBe("MANAGER_UNAVAILABLE");
    } finally {
      f.release();
      f.reader.close();
      await f.reader.settled();
    }
  },
);

async function holdNegativeReviewTail() {
  const fixture = await admissionReview();
  let reached!: () => void;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = Reflect.get(fixture.controller, "reconcile").bind(fixture.controller) as (
    id: string,
  ) => Promise<void>;
  let once = true;
  // Delay AFTER the real reconciliation publishes negative review, without fabricating a pending entry.
  Reflect.set(fixture.controller, "reconcile", async (id: string) => {
    await original(id);
    if (
      once &&
      id === fixture.task.id &&
      store.getTask(id, "owner")!.task.review?.status === "needs_rework"
    ) {
      once = false;
      reached();
      await released;
    }
  });
  finishGraph(fixture.reviewer, true);
  await held;
  return { ...fixture, release };
}

test("repair joins its real terminal negative-review drain and coalesces its observation wakes until CAS", async () => {
  const f = await holdNegativeReviewTail();
  try {
    const current = store.getTask(f.task.id, "owner")!;
    const batch = queue.store.get(f.reviewer.parentId, f.reviewer.requestId)!;
    const stageCalls = vi.mocked(ports.execution!.stageSpecialist).mock.calls.length;
    const originalDispatch = service.dispatchApproved.bind(service);
    const dispatch = vi.spyOn(service, "dispatchApproved").mockImplementation(async (...args) => {
      expect(Reflect.get(f.controller, "adaptationClaims").size).toBe(0);
      return originalDispatch(...args);
    });
    let before = 0;
    let after = 0;
    ports.execution!.adaptation = {
      validate: async ({ task, plan }) => {
        if ((task.executionGeneration ?? 0) < plan.generation) {
          for (let i = 0; i < 20; i++) service.getQueueHooks()!.onTransition(batch);
          await new Promise<void>((resolve) => setImmediate(resolve));
          expect(store.getTask(f.task.id, "owner")).toEqual(current);
          expect(vi.mocked(ports.execution!.stageSpecialist).mock.calls).toHaveLength(stageCalls);
        }
        return {
          assertCurrent() {
            before++;
            authority().assertCurrent();
          },
          assertAppliedCurrent() {
            after++;
            authority().assertCurrent();
          },
        };
      },
    };
    service.getQueueHooks()!.onTransition(batch);
    service.getQueueHooks()!.onTransition(batch);
    const repaired = service.adaptApproved(
      {
        taskId: f.task.id,
        expectedRevision: current.task.revision,
        expectedGeneration: 0,
        reason: "Correct within approval after the observed negative review",
        steps: current.task.proposal.steps.map((step) =>
          Object.assign({}, step, { specialistId: "repair-specialist" }),
        ),
      },
      authority("drained-repair", "coordinator"),
    );
    await vi.waitFor(() => expect(Reflect.get(f.controller, "adaptationClaims").size).toBe(1));
    expect(() => f.controller.assertCanAdapt(f.task.id, "owner")).toThrow(
      "MANAGER_EXECUTION_UNCERTAIN",
    );
    expect(before).toBe(0);
    f.release();
    await repaired;
    expect(after).toBe(1);
    expect(before).toBeGreaterThanOrEqual(1);
    expect(dispatch).toHaveBeenCalledOnce();
    expect(store.getTask(f.task.id, "owner")!.executionPlan?.generation).toBe(1);
    dispatch.mockRestore();
    await service.settled();
  } finally {
    f.release();
    f.reader.close();
    await f.reader.settled();
  }
});

test.each(["revoked", "cancelled", "revision", "disposed"] as const)(
  "waiting metadata repair denies %s without accepting a new generation",
  async (change) => {
    const f = await holdNegativeReviewTail();
    try {
      const current = store.getTask(f.task.id, "owner")!;
      const validate = vi.fn(async (_input, actor: ManagerAuthority) => ({
        assertCurrent: actor.assertCurrent,
        assertAppliedCurrent: actor.assertCurrent,
      }));
      ports.execution!.adaptation = { validate };
      const repair = service.adaptApproved(
        {
          taskId: f.task.id,
          expectedRevision: current.task.revision,
          expectedGeneration: 0,
          reason: "Correct bounded work",
          steps: current.task.proposal.steps,
        },
        authority("waiting-repair", "coordinator"),
      );
      const denied = expect(repair).rejects.toThrow();
      await vi.waitFor(() => expect(Reflect.get(f.controller, "adaptationClaims").size).toBe(1));
      if (change === "revoked") revoked = true;
      if (change === "disposed") service.dispose();
      if (change === "cancelled")
        await service.handle(
          {
            action: "cancel",
            taskId: f.task.id,
            expectedRevision: current.task.revision,
          },
          authority("cancel-while-waiting"),
        );
      if (change === "revision")
        store.saveTask({
          managerId,
          principalKey: "owner",
          requestId: "changed-while-waiting",
          task: current.task,
          expectedRevision: current.task.revision,
        });
      if (change === "disposed") await denied;
      f.release();
      await denied;
      expect(validate).not.toHaveBeenCalled();
      expect(store.getTask(f.task.id, "owner")!.executionPlan).toBeUndefined();
      expect(Reflect.get(f.controller, "adaptationClaims").size).toBe(0);
      await service.settled();
    } finally {
      f.release();
      f.reader.close();
      await f.reader.settled();
    }
  },
);

test("active Queue work refuses adaptation before joining a pending chain", async () => {
  const task = await approve();
  await service.settled();
  const graph = store.execution.list(task.id)[0];
  const claimed = queue.store.claim(graph.parentId, graph.requestId, "active", Date.now(), 30_000)!;
  const transition = {
    parentId: graph.parentId,
    requestId: graph.requestId,
    taskId: claimed.id,
    token: claimed.lease!.token,
    now: Date.now(),
  };
  queue.store.transition({ ...transition, update: { kind: "initialize" } });
  queue.store.transition({ ...transition, update: { kind: "dispatch" } });
  const validate = vi.fn(async (_input, actor: ManagerAuthority) => ({
    assertCurrent: actor.assertCurrent,
    assertAppliedCurrent: actor.assertCurrent,
  }));
  ports.execution!.adaptation = { validate };
  const current = store.getTask(task.id, "owner")!;
  await expect(
    service.adaptApproved(
      {
        taskId: task.id,
        expectedRevision: current.task.revision,
        expectedGeneration: 0,
        reason: "Cannot wait for this native run",
        steps: current.task.proposal.steps,
      },
      authority("active-denied", "coordinator"),
    ),
  ).rejects.toThrow("MANAGER_EXECUTION_UNCERTAIN");
  expect(validate).not.toHaveBeenCalled();
  expect(store.getTask(task.id, "owner")).toEqual(current);
  expect(Reflect.get(Reflect.get(service, "execution"), "adaptationClaims").size).toBe(0);
});

test("a missing committed terminal receipt refuses a negative-review tail before waiting", async () => {
  const f = await holdNegativeReviewTail();
  try {
    const current = store.getTask(f.task.id, "owner")!;
    const row = queue.store.get(f.reviewer.parentId, f.reviewer.requestId)!.tasks[0];
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
    const raw = new DatabaseSync(path.join(directory, "manager.sqlite"));
    try {
      // Simulate missing persisted owner evidence; Queue.phase must not substitute for it.
      raw
        .prepare("DELETE FROM manager_records WHERE kind='execution-witness' AND id=?")
        .run(managerDigest([row.id, row.messageId]));
    } finally {
      raw.close();
    }
    const validate = vi.fn(async (_input, actor: ManagerAuthority) => ({
      assertCurrent: actor.assertCurrent,
      assertAppliedCurrent: actor.assertCurrent,
    }));
    ports.execution!.adaptation = { validate };
    await expect(
      service.adaptApproved(
        {
          taskId: f.task.id,
          expectedRevision: current.task.revision,
          expectedGeneration: 0,
          reason: "Cannot borrow the missing native proof",
          steps: current.task.proposal.steps,
        },
        authority("missing-witness", "coordinator"),
      ),
    ).rejects.toThrow("MANAGER_EXECUTION_UNCERTAIN");
    expect(validate).not.toHaveBeenCalled();
    expect(store.getTask(f.task.id, "owner")).toEqual(current);
    expect(Reflect.get(f.controller, "adaptationClaims").size).toBe(0);
  } finally {
    f.release();
    f.reader.close();
    await f.reader.settled();
  }
});

test.each(["disposed", "aborted"] as const)(
  "held active adaptation %s settles promptly and its late read cannot reach CAS",
  async (change) => {
    const task = await approve();
    await service.settled();
    const graph = store.execution.list(task.id)[0];
    const batch = queue.store.get(graph.parentId, graph.requestId)!;
    queue.cancelWaiting(batch.parentId, batch.requestId, batch.revision);
    await service.settled();
    const current = store.getTask(task.id, "owner")!;
    let reached!: () => void;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const after = vi.fn(() => authority().assertCurrent());
    ports.execution!.adaptation = {
      validate: async (_input, actor) => {
        reached();
        await released;
        return { assertCurrent: actor.assertCurrent, assertAppliedCurrent: after };
      },
    };
    const abort = new AbortController();
    const initiator = { ...authority("active-read-repair", "coordinator"), signal: abort.signal };
    const repair = service.adaptApproved(
      {
        taskId: task.id,
        expectedRevision: current.task.revision,
        expectedGeneration: 0,
        reason: "Held current native metadata read",
        steps: current.task.proposal.steps,
      },
      initiator,
    );
    const denied = expect(repair).rejects.toThrow(
      change === "disposed" ? "MANAGER_UNAVAILABLE" : "MANAGER_ACCESS_DENIED",
    );
    await held;
    if (change === "disposed") service.dispose();
    else abort.abort();
    await denied;
    const controller = Reflect.get(service, "execution") as ManagerExecutionController;
    expect(Reflect.get(controller, "adaptationClaims").size).toBe(0);
    expect(Reflect.get(controller, "pending").size).toBeGreaterThan(0);
    expect(store.getTask(task.id, "owner")).toEqual(current);
    release();
    await service.settled();
    expect(after).not.toHaveBeenCalled();
    expect(store.getTask(task.id, "owner")).toEqual(current);
  },
);

test("negative review repair requires actual changed output and a fresh review; unknown Manager outcome cannot be retried by repair", async () => {
  const file = path.join(directory, "repair.md");
  await writeFile(file, "Original result missing citations");
  const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  const body = edit();
  body.output.path = "repair.md";
  body.steps[0].expectedOutputs = ["repair.md"];
  const inspect = async (task: ManagerTask) => {
    const bytes = await readFile(file);
    const generation = store.getTask(task.id, "owner")!.executionPlan?.generation ?? 0;
    const producer = store.execution
      .list(task.id)
      .find(
        (graph) => graph.role === "producer" && (graph.executionGeneration ?? 0) === generation,
      )!;
    return [
      {
        id: "actual-report",
        name: "repair.md",
        mimeType: "text/markdown",
        hostId: "host",
        projectId: "project",
        workspaceId: "workspace",
        agentId: producer.steps[0].inspection!.placement.agentId,
        path: "repair.md",
        fileReference: "authorized/repair.md",
        revision: digest(bytes),
        digest: digest(bytes),
        sizeBytes: bytes.length,
        availability: "available" as const,
      },
    ];
  };
  const reader = createManagerReviewService({
    inspectAgent: async () => undefined,
    readDeliverable: async () => {
      const bytes = await readFile(file);
      return { bytes, revision: digest(bytes) };
    },
    revalidateSources: async () => [],
    readReviewEvidence: async () => undefined,
    assertEvidenceCurrent: async () => {
      throw new Error("Native review qualification is a separate owner check");
    },
    assertInspectionCurrent: (_task, receipt) => {
      if (receipt.outputs[0].deliverable.digest !== digest(readFileSync(file)))
        throw new ManagerError("MANAGER_RESULT_STALE");
    },
    readExecutionContext: async (task) => executionReviewContext(task),
    assertExecutionContextCurrent: (task, context) => {
      if (managerDigest(context) !== managerDigest(executionReviewContext(task)))
        throw new ManagerError("MANAGER_RESULT_STALE");
    },
  });
  try {
    ports.execution!.inspectResult = inspect;
    ports.execution!.prepareReviewObjective = (task, attempt, actor) =>
      reader.prepareReview(task, attempt, actor);
    ports.execution!.prepareExecutionReviewObjective = (task, attempt, actor, context) =>
      reader.prepareExecutionReview(task, attempt, actor, context);
    ports.execution!.qualifyExecutionReview = (input) => ports.execution!.qualifyReview(input);
    ports.execution!.adaptation = {
      validate: async (_input, actor) => ({
        assertCurrent: actor.assertCurrent,
        assertAppliedCurrent: actor.assertCurrent,
      }),
    };
    let verdict: "needs_rework" | "passed" = "needs_rework";
    // This injected verdict isolates controller repair choreography; no native success is claimed.
    ports.execution!.qualifyReview = async ({ task, queueTask }) => ({
      attemptId: queueTask.id,
      resultRevision: task.resultRevision,
      status: verdict,
      turnId: "fixture-review-turn",
      itemId: "fixture-review:2",
      evidenceDigest: "e".repeat(64),
      outputDigests: task.deliverables.map((output) => output.digest),
      summary: "Fixture independent verdict",
    });
    const approved = await approve(body);
    await service.settled();
    finishGraph(store.execution.list(approved.id)[0]);
    await service.settled();
    const firstReview = store.execution
      .list(approved.id)
      .find((graph) => graph.role === "reviewer")!;
    finishGraph(firstReview);
    await service.settled();
    const rejected = store.getTask(approved.id, "owner")!;
    expect(rejected.task.review?.status).toBe("needs_rework");
    const input = {
      taskId: approved.id,
      expectedRevision: rejected.task.revision,
      expectedGeneration: 0,
      reason: "Correct citations after independent review",
      steps: body.steps.map((step) =>
        Object.assign({}, step, {
          objective: "Correct missing citations within the approved outcome",
        }),
      ),
    };
    await service.adaptApproved(input, authority("repair-content", "coordinator"));
    await service.settled();
    const secondProducer = store.execution
      .list(approved.id)
      .find((graph) => graph.role === "producer" && graph.executionGeneration === 1)!;
    finishGraph(secondProducer, true);
    await service.settled();
    expect(store.getTask(approved.id, "owner")!.task.failure?.code).toBe("MANAGER_RESULT_STALE");
    expect(
      store.execution.list(approved.id).filter((graph) => graph.role === "reviewer"),
    ).toHaveLength(1);
    await writeFile(file, "Corrected result with the required citations");
    await service.dispatchApproved(approved.id, authority("continue", "coordinator"));
    await service.settled();
    const secondReview = store.execution
      .list(approved.id)
      .find((graph) => graph.role === "reviewer" && graph.executionGeneration === 1)!;
    expect(secondReview.requestId).not.toBe(firstReview.requestId);
    expect(secondReview.inspectionDigest).not.toBe(firstReview.inspectionDigest);
    expect(
      secondReview.inspectionReceipt!.outputs[0].passages.map((passage) => passage.text).join(" "),
    ).toContain("Corrected result");
    verdict = "passed";
    ports.execution!.verifyOutcome = async (task, _outputs, review) => {
      const receipt = store.getReviewInspectionReceipt(review.attemptId, "owner")!;
      const messageId = "actual-unknown-" + task.id;
      store.execution.reserveOutcomeAttempt({
        taskId: task.id,
        messageId,
        principalKey: "owner",
        authorityKey: principal.authorityKey,
        proposalRevision: task.proposal.revision,
        proposalDigest: task.proposal.digest,
        resultRevision: task.resultRevision,
        reviewDigest: managerDigest(review),
        inspectionDigest: receipt.inspectionDigest,
      });
      store.execution.beginOutcomeAttempt(messageId, "owner");
      store.execution.markOutcomeUncertain(messageId, "owner");
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    };
    finishGraph(secondReview);
    await service.settled();
    const uncertain = store.getTask(approved.id, "owner")!;
    const graphCount = store.execution.list(approved.id).length;
    await expect(
      service.adaptApproved(
        { ...input, expectedRevision: uncertain.task.revision, expectedGeneration: 1 },
        authority("cannot-retry-unknown", "coordinator"),
      ),
    ).rejects.toThrow("MANAGER_EXECUTION_UNCERTAIN");
    expect(store.execution.list(approved.id)).toHaveLength(graphCount);
    expect(uncertain.task.approved).toEqual(approved.approved);
  } finally {
    reader.close();
    await reader.settled();
  }
});

test.each(["coordinator", "continuation"] as const)(
  "%s cannot approve even with a durable grant reference",
  async (origin) => {
    const snapshot = await service.handle(
      { action: "propose", managerId, request: "Create spreadsheet", proposal: edit() },
      authority(),
    );
    const task = snapshot.tasks[0];
    await expect(
      service.handle(
        {
          action: "approve",
          taskId: task.id,
          expectedRevision: task.revision,
          proposalRevision: task.proposal.revision,
          proposalDigest: task.proposal.digest,
        },
        authority("not-user", origin),
      ),
    ).rejects.toThrow("MANAGER_ACCESS_DENIED");
    expect(store.getTask(task.id, "owner")!.task.approved).toBeUndefined();
    expect(ports.execution!.stageSpecialist).not.toHaveBeenCalled();
  },
);

test("stale digest and current-grant revocation cannot stage or queue a worker", async () => {
  const task = (
    await service.handle(
      { action: "propose", managerId, request: "Create spreadsheet", proposal: edit() },
      authority(),
    )
  ).tasks[0];
  await expect(
    service.handle(
      {
        action: "approve",
        taskId: task.id,
        expectedRevision: task.revision,
        proposalRevision: task.proposal.revision,
        proposalDigest: "a".repeat(64),
      },
      authority(),
    ),
  ).rejects.toThrow("MANAGER_REVISION_CONFLICT");
  ports.execution!.restoreAuthority = async () => {
    revoked = true;
    return authority("restore", "continuation");
  };
  await expect(
    service.handle(
      {
        action: "approve",
        taskId: task.id,
        expectedRevision: task.revision,
        proposalRevision: task.proposal.revision,
        proposalDigest: task.proposal.digest,
      },
      authority(),
    ),
  ).rejects.toThrow("MANAGER_ACCESS_DENIED");
  expect(ports.execution!.stageSpecialist).not.toHaveBeenCalled();
});

test("project snapshots deny nested proposal and deliverable escape", async () => {
  const task = (
    await service.handle(
      { action: "propose", managerId, request: "Create spreadsheet", proposal: edit() },
      authority(),
    )
  ).tasks[0];
  store.saveTask({
    managerId,
    principalKey: "owner",
    requestId: "internal-corrupt-scope",
    task: {
      ...task,
      proposal: {
        ...task.proposal,
        revision: 1,
        reviewer: { ...task.proposal.reviewer, projectId: "other" },
      },
    },
    expectedRevision: task.revision,
  });
  await expect(service.snapshot(managerId, authority())).rejects.toThrow("MANAGER_SCOPE_INVALID");
});

test("context CAS host-stamps edits and removal/reselection, stable replay survives progress", async () => {
  const source = {
    id: "annual",
    kind: "local" as const,
    hostId: "host",
    projectId: "project",
    workspaceId: "workspace",
    path: "annual.csv",
    format: "csv",
    title: "Annual",
    selectionRevision: 999,
  };
  const context = {
    action: "setProjectContext" as const,
    managerId,
    hostId: "host",
    projectId: "project",
    workspaceId: "workspace",
    description: "Finance evidence",
    sources: [source],
    expectedRevision: 0,
  };
  const first = await service.handle(context, authority("context-1"));
  expect(first.projects![0].sources[0].selectionRevision).toBe(0);
  await service.handle(context, authority("context-1"));
  await service.handle(
    { ...context, expectedRevision: 1, sources: [{ ...source, path: "changed.csv" }] },
    authority("context-2"),
  );
  expect(store.listProjectContexts(managerId, "owner")[0].sources[0].selectionRevision).toBe(1);
  await service.handle({ ...context, expectedRevision: 2, sources: [] }, authority("context-3"));
  await service.handle(
    { ...context, expectedRevision: 3, sources: [{ ...source, path: "changed.csv" }] },
    authority("context-4"),
  );
  expect(store.listProjectContexts(managerId, "owner")[0].sources[0].selectionRevision).toBe(2);
  const digest = store.getSourceManifestDigest(managerId, "owner");
  await service.handle(
    { action: "propose", managerId, request: "Create spreadsheet", proposal: edit() },
    authority(),
  );
  expect(store.getSourceManifestDigest(managerId, "owner")).toBe(digest);
});

test("request cancellation retires source/action delivery before durable proposal mutation", async () => {
  const abort = new AbortController();
  ports.prepareProposal = async (_manager, value) => {
    abort.abort();
    return value;
  };
  await expect(
    service.handle(
      { action: "propose", managerId, request: "Create spreadsheet", proposal: edit() },
      { ...authority(), signal: abort.signal },
    ),
  ).rejects.toThrow();
  expect(store.page(managerId, "owner").tasks).toHaveLength(0);
});

test("task-empty snapshots fence context edits after project inspection while unrelated context remains independent", async () => {
  await service.handle(
    {
      action: "setProjectContext",
      managerId,
      hostId: "host",
      projectId: "project",
      workspaceId: "workspace",
      description: "Initial",
      sources: [],
      expectedRevision: 0,
    },
    authority(),
  );
  ports.authorizeProjectContext = async (context) => {
    store.contexts.save({
      managerId,
      principalKey: "owner",
      requestId: "held-edit",
      context: { ...context, description: "Changed while delivering" },
      expectedRevision: 1,
    });
  };
  await expect(service.snapshot(managerId, authority())).rejects.toThrow(
    "MANAGER_REVISION_CONFLICT",
  );
  ports.authorizeProjectContext = async () => {};
  expect((await service.snapshot(managerId, authority())).projects![0].description).toBe(
    "Changed while delivering",
  );
  expect(store.page(managerId, "owner").tasks).toEqual([]);
});

test("project metadata delivery also fails closed when the required final host fence is absent", async () => {
  const guard = ports.assertDeliveryCurrent;
  delete (ports as Partial<ManagerServicePorts>).assertDeliveryCurrent;
  await expect(service.snapshot(managerId, authority())).rejects.toThrow("MANAGER_ACCESS_DENIED");
  ports.assertDeliveryCurrent = guard;
  expect((await service.snapshot(managerId, authority())).projects).toHaveLength(1);
});

test("running deadline begins at the durable running transition, restores unchanged, and interrupts only its task", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  const body = edit();
  body.limits.runningSeconds = 1;
  const task = (
    await service.handle(
      { action: "propose", managerId, request: "Create spreadsheet", proposal: body },
      authority(),
    )
  ).tasks[0];
  await service.handle(
    {
      action: "approve",
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    },
    authority(),
  );
  const execution = store.execution.list(task.id)[0];
  expect(execution.runningDeadline).toBeUndefined();
  await service.restore();
  expect(store.execution.get(execution.id)!.runningDeadline).toBeUndefined();
  const claimed = queue.store.claim(
    execution.parentId,
    execution.requestId,
    "test-lease",
    Date.now(),
    30_000,
  )!;
  const input = {
    parentId: execution.parentId,
    requestId: execution.requestId,
    taskId: claimed.id,
    token: claimed.lease!.token,
    now: Date.now(),
  };
  queue.store.transition({ ...input, update: { kind: "initialize" } });
  const running = queue.store.transition({ ...input, update: { kind: "dispatch" } });
  service.getQueueHooks()!.onTransition(queue.store.get(execution.parentId, execution.requestId)!);
  const deadline = store.execution.get(execution.id)!.runningDeadline!;
  expect(deadline).toBe(Date.now() + 1000);
  await service.restore();
  expect(store.execution.get(execution.id)!.runningDeadline).toBe(deadline);
  await vi.advanceTimersByTimeAsync(1001);
  expect(ports.execution!.interrupt).toHaveBeenCalledWith(
    { taskId: task.id, agentId: running.agentId, clientMessageId: running.messageId },
    expect.any(Object),
  );
  expect(ports.execution!.interrupt).toHaveBeenCalledOnce();
  expect(store.getTask(task.id, "owner")!.task).toMatchObject({
    state: "needs_input",
    failure: { code: "MANAGER_UNAVAILABLE" },
  });
});

test("native failure journal survives reopen, remains unknown before failed Queue commit and requires exact current issuer/generation", async () => {
  const task = await approve();
  const graph = store.execution.list(task.id)[0];
  const claimed = queue.store.claim(
    graph.parentId,
    graph.requestId,
    "failure-lease",
    Date.now(),
    30_000,
  )!;
  const transition = {
    parentId: graph.parentId,
    requestId: graph.requestId,
    taskId: claimed.id,
    token: claimed.lease!.token,
    now: Date.now(),
  };
  queue.store.transition({ ...transition, update: { kind: "initialize" } });
  const conversation = { provider: "codex", nativeId: "metadata-native-failed-turn" };
  await service.getQueueHooks()!.associateInitialized!({
    parentId: graph.parentId,
    requestId: graph.requestId,
    queueTaskId: claimed.id,
    agentId: claimed.agentId,
    conversation,
  });
  queue.store.transition({ ...transition, update: { kind: "dispatch" } });
  const batch = queue.store.get(graph.parentId, graph.requestId)!;
  const queued = batch.tasks[0];
  const prompt = queuedTaskPrompt(batch, queued);
  const receipt = createManagerFailedTurnReceipt({
    batch,
    task: queued,
    hostId: "host",
    messageId: queued.messageId!,
    turnId: "metadata-started-turn",
    terminalTurnId: "metadata-started-turn",
    prompt,
    conversation,
    committed: {
      epoch: "metadata-epoch",
      rows: [
        {
          seq: 1,
          turnId: "metadata-started-turn",
          timestamp: new Date().toISOString(),
          item: { type: "user_message", text: prompt, clientMessageId: queued.messageId },
        },
      ],
    },
  });
  for (const changed of [
    { objectiveDigest: "a".repeat(64) },
    { agentId: "other-agent" },
    { conversation: { ...conversation, nativeId: "other-native" } },
    { queueTaskId: "other-queue" },
    { messageId: "not-dispatched-message" },
  ])
    await expect(
      service.getQueueHooks()!.recordFailure!({ ...receipt, ...changed }),
    ).rejects.toThrow();
  const originalRestore = ports.execution!.restoreAuthority;
  ports.execution!.restoreAuthority = async () => ({
    ...authority("borrowed", "continuation"),
    durablePrincipal: { ...principal, principalId: "other-actor" },
  });
  await expect(service.getQueueHooks()!.recordFailure!(receipt)).rejects.toThrow(
    "MANAGER_ACCESS_DENIED",
  );
  ports.execution!.restoreAuthority = originalRestore;
  await service.getQueueHooks()!.recordFailure!(receipt);
  store.execution.recordFailureReceipt(receipt);
  expect(queue.store.get(graph.parentId, graph.requestId)!.tasks[0].phase).toBe("running");
  expect(
    service.getFailedProducerReceipt(task.id, task.proposal.steps[0].id, authority()),
  ).toBeUndefined();
  expect(() =>
    store.execution.recordFailureReceipt({ ...receipt, failedAt: new Date(0).toISOString() }),
  ).toThrow("MANAGER_EXECUTION_UNCERTAIN");
  const reopened = new ManagerStore(path.join(directory, "manager.sqlite"), "host");
  try {
    expect(reopened.getExecutionFailureReceipt(queued.id, queued.messageId!, "owner")).toEqual(
      receipt,
    );
    expect(() =>
      reopened.getExecutionFailureReceipt(queued.id, queued.messageId!, "device:other"),
    ).toThrow("MANAGER_ACCESS_DENIED");
    expect(reopened.getExecutionWitness(queued.id, queued.messageId!, "owner")).toBeNull();
  } finally {
    reopened.close();
  }
  queue.store.transition({ ...transition, update: { kind: "finish", success: false } });
  service.getQueueHooks()!.onTransition(queue.store.get(graph.parentId, graph.requestId)!);
  await service.settled();
  expect(store.getTask(task.id, "owner")!.task.state).toBe("failed");
  expect(
    service.getFailedProducerReceipt(task.id, task.proposal.steps[0].id, authority())?.receipt,
  ).toEqual(receipt);
  expect(() => service.getFailedProducerReceipt(task.id, "foreign-step", authority())).toThrow(
    "MANAGER_SCOPE_INVALID",
  );
  expect(() =>
    service.getFailedProducerReceipt(task.id, task.proposal.steps[0].id, {
      ...authority(),
      durablePrincipal: { ...principal, authorityKey: "changed-issuer-grant" },
    }),
  ).toThrow("MANAGER_ACCESS_DENIED");
  revoked = true;
  expect(() =>
    service.getFailedProducerReceipt(task.id, task.proposal.steps[0].id, authority()),
  ).toThrow("MANAGER_ACCESS_DENIED");
  revoked = false;
  ports.execution!.adaptation = {
    validate: async () => ({
      assertCurrent: () => authority().assertCurrent(),
      assertAppliedCurrent: () => authority().assertCurrent(),
    }),
  };
  const failed = store.getTask(task.id, "owner")!.task;
  await service.adaptApproved(
    {
      taskId: task.id,
      expectedRevision: failed.revision,
      expectedGeneration: 0,
      reason: "Repair within original resources",
      steps: failed.proposal.steps,
    },
    authority("repair", "coordinator"),
  );
  expect(store.getTask(task.id, "owner")!.task.executionGeneration).toBe(1);
  expect(
    service.getFailedProducerReceipt(task.id, task.proposal.steps[0].id, authority()),
  ).toBeUndefined();
  expect(() => store.execution.recordFailureReceipt(receipt)).toThrow("MANAGER_APPROVAL_REQUIRED");
  expect(queue.store.get(graph.parentId, graph.requestId)!.tasks[0].messageId).toBe(
    queued.messageId,
  );
});

async function approve(body = edit()) {
  const task = (
    await service.handle(
      { action: "propose", managerId, request: "Create spreadsheet", proposal: body },
      authority(),
    )
  ).tasks.find((item) => item.state === "awaiting_approval")!;
  await service.handle(
    {
      action: "approve",
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    },
    authority(),
  );
  return store.getTask(task.id, "owner")!.task;
}
function executionReviewContext(task: ManagerTask) {
  const effective = managerEffectiveExecution(store.getTask(task.id, "owner")!);
  const terminals = effective.steps.map(
    (step) => service.getProducerTerminal(task.id, step.id, authority("inspect", "continuation"))!,
  );
  return createManagerPeerExecutionReviewContext(
    {
      proposal: effective.approvedEnvelope,
      generation: effective.execution.generation,
      plan: effective.plan,
    },
    terminals,
  );
}

/** Synthetic committed-row owner fixtures isolate choreography; actual Queue/AgentManager qualification is checked by the runtime suite. */
function recordSyntheticProducerWitness(record: ManagerExecutionRecord) {
  const batch = queue.store.get(record.parentId, record.requestId)!;
  const queued = batch.tasks[0],
    step = record.steps[0];
  const conversation = {
    provider: step.resource.provider,
    nativeId: `unit-native-${queued.agentId}`,
  };
  store.execution.associate(record.id, step.queueTaskId, {
    ...step.inspection!,
    availability: "available",
    conversation,
  });
  const prompt = queuedTaskPrompt(batch, queued),
    turnId = `unit-turn-${queued.id}`;
  const timestamp = new Date().toISOString();
  store.execution.recordWitness(
    createManagerTurnWitness({
      batch,
      task: queued,
      hostId: "host",
      messageId: queued.messageId!,
      turnId,
      terminalTurnId: turnId,
      prompt,
      conversation,
      committed: {
        epoch: "unit-epoch",
        rows: [
          {
            seq: 1,
            turnId,
            timestamp,
            item: { type: "user_message", text: prompt, clientMessageId: queued.messageId },
          },
          {
            seq: 2,
            turnId,
            timestamp,
            item: { type: "assistant_message", text: "Produced the fixture report" },
          },
        ],
      },
    }),
  );
}

function finishGraph(record: ManagerExecutionRecord, withWitness = false) {
  const claimed = queue.store.claim(
    record.parentId,
    record.requestId,
    "unit-lease",
    Date.now(),
    30_000,
  )!;
  const input = {
    parentId: record.parentId,
    requestId: record.requestId,
    taskId: claimed.id,
    token: claimed.lease!.token,
    now: Date.now(),
  };
  queue.store.transition({ ...input, update: { kind: "initialize" } });
  queue.store.transition({ ...input, update: { kind: "dispatch" } });
  if (withWitness) recordSyntheticProducerWitness(record);
  queue.store.transition({ ...input, update: { kind: "finish", success: true } });
  service.getQueueHooks()!.onTransition(queue.store.get(record.parentId, record.requestId)!);
}

test.each([
  { change: "none", state: "complete" },
  {
    change: "output replaced before the fence",
    state: "needs_input",
    code: "MANAGER_RESULT_STALE",
  },
  { change: "refusal inside the fence", state: "needs_input", code: "MANAGER_REVIEW_REQUIRED" },
  { change: "rejected canonical read", state: "needs_input", code: "MANAGER_RESULT_STALE" },
  {
    change: "output replaced during the canonical read",
    state: "needs_input",
    code: "MANAGER_RESULT_STALE",
  },
  {
    change: "approval revoked during the canonical read",
    state: "needs_input",
    code: "MANAGER_ACCESS_DENIED",
  },
  { change: "task revised during the canonical read", state: "in_review" },
])(
  "final result fence after held validation: $change gives $state without affecting another task",
  async ({ change, state, code }) => {
    const outputPath = path.join(directory, "report.md");
    await writeFile(outputPath, "Verified 2025 and 2026 figures");
    const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
    const body = edit();
    body.output.path = "report.md";
    body.steps[0].expectedOutputs = ["report.md"];
    let packet: ManagerReviewInspectionReceipt | undefined;
    const inspect = async (task: ManagerTask) => {
      const bytes = await readFile(outputPath);
      return [
        {
          id: "report",
          name: "report.md",
          mimeType: "text/markdown",
          hostId: "host",
          projectId: "project",
          workspaceId: "workspace",
          agentId: store.execution.list(task.id).find((graph) => graph.role === "producer")!
            .steps[0].inspection!.placement.agentId,
          path: "report.md",
          fileReference: "scope/report.md",
          revision: digest(bytes),
          digest: digest(bytes),
          sizeBytes: bytes.length,
          availability: "available" as const,
        },
      ];
    };
    ports.execution!.inspectResult = inspect;
    const reader = createManagerReviewService({
      inspectAgent: async () => undefined,
      readDeliverable: async () => {
        const bytes = await readFile(outputPath);
        return { bytes, revision: digest(bytes) };
      },
      revalidateSources: async () => [],
      readReviewEvidence: async () => undefined,
      assertEvidenceCurrent: async () => {
        throw new Error("Native review is outside this controller unit test");
      },
      assertInspectionCurrent: (_task, receipt) => {
        if (receipt.outputs[0].deliverable.digest !== digest(readFileSync(outputPath)))
          throw new ManagerError("MANAGER_RESULT_STALE");
      },
    });
    ports.execution!.prepareReviewObjective = async (task, attempt, actor) => {
      const prepared = await reader.prepareReview(task, attempt, actor);
      packet = prepared.inspectionReceipt;
      return prepared;
    };
    // This unit port isolates the controller's final fence. Native qualification is independently tested by the review owner.
    ports.execution!.qualifyReview = async ({ task, queueTask }) => ({
      attemptId: queueTask.id,
      resultRevision: task.resultRevision,
      status: "passed",
      turnId: "fixture-reviewed-turn",
      itemId: "fixture-epoch:2",
      evidenceDigest: "a".repeat(64),
      outputDigests: task.deliverables.map((item) => item.digest),
      summary: "Fixture passed",
    });
    let finalValidation = false;
    let reached!: () => void;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    ports.execution!.verifyOutcome = async (task, _outputs, review) => {
      const reservation = {
        principalKey: "owner",
        authorityKey: principal.authorityKey,
        taskId: task.id,
        messageId: `outcome-${task.id}`,
        proposalRevision: task.proposal.revision,
        proposalDigest: task.proposal.digest,
        resultRevision: task.resultRevision,
        reviewDigest: managerDigest(review),
        inspectionDigest: packet!.inspectionDigest,
      };
      const reserved = store.execution.reserveOutcomeAttempt(reservation);
      expect(reserved.state).toBe("reserved");
      expect(store.execution.reserveOutcomeAttempt(reservation)).toEqual(reserved);
      expect(() =>
        store.execution.reserveOutcomeAttempt({ ...reservation, authorityKey: "borrowed-issuer" }),
      ).toThrow("MANAGER_APPROVAL_REQUIRED");
      expect(() =>
        store.execution.reserveOutcomeAttempt({
          ...reservation,
          resultRevision: task.resultRevision + 1,
        }),
      ).toThrow("MANAGER_REVIEW_REQUIRED");
      store.execution.beginOutcomeAttempt(reservation.messageId, "owner");
      expect(() => store.execution.beginOutcomeAttempt(reservation.messageId, "owner")).toThrow(
        "MANAGER_EXECUTION_UNCERTAIN",
      );
      const witness: ManagerExecutionWitness = {
        parentId: "anchor",
        requestId: reservation.messageId,
        queueTaskId: reservation.messageId,
        agentId: "anchor",
        hostId: "host",
        messageId: reservation.messageId,
        conversation: { provider: "claude", nativeId: "fixture-outcome-native" },
        turnId: "fixture-outcome-turn",
        terminal: { turnId: "fixture-outcome-turn", status: "completed" },
        user: {
          epoch: "outcome-epoch",
          sequence: 1,
          itemId: "outcome-epoch:1",
          textDigest: "b".repeat(64),
        },
        assistant: {
          epoch: "outcome-epoch",
          sequence: 2,
          itemId: "outcome-epoch:2",
          textDigest: "c".repeat(64),
          text: "Fixture negative semantic verdict",
        },
        objectiveDigest: "b".repeat(64),
        promptDigest: "b".repeat(64),
        completedAt: new Date().toISOString(),
      };
      expect(() =>
        store.execution.recordOutcomeWitness({
          ...reservation,
          witness: { ...witness, agentId: "borrowed-manager" },
        }),
      ).toThrow("MANAGER_SCOPE_INVALID");
      store.execution.recordOutcomeWitness({ ...reservation, witness });
      store.execution.recordOutcomeWitness({ ...reservation, witness });
      const reopened = new ManagerStore(path.join(directory, "manager.sqlite"), "host");
      try {
        expect(
          reopened.execution.getOutcomeWitness(reservation.messageId, "owner")?.witness,
        ).toEqual(witness);
        expect(() =>
          reopened.execution.getOutcomeWitness(reservation.messageId, "device:other"),
        ).toThrow("MANAGER_ACCESS_DENIED");
        expect(() =>
          reopened.execution.beginOutcomeAttempt(reservation.messageId, "owner"),
        ).toThrow("MANAGER_EXECUTION_UNCERTAIN");
      } finally {
        reopened.close();
      }
      const unknown = { ...reservation, messageId: `unknown-${task.id}` };
      store.execution.reserveOutcomeAttempt(unknown);
      store.execution.beginOutcomeAttempt(unknown.messageId, "owner");
      store.execution.markOutcomeUncertain(unknown.messageId, "owner");
      expect(store.execution.getOutcomeWitness(unknown.messageId, "owner")?.state).toBe(
        "uncertain",
      );
      expect(() => store.execution.beginOutcomeAttempt(unknown.messageId, "owner")).toThrow(
        "MANAGER_EXECUTION_UNCERTAIN",
      );
      finalValidation = true;
    };
    ports.prepareProposal = async (_manager, value) => {
      if (finalValidation) {
        reached();
        await released;
      }
      return { ...value, sourceEvidence: [] };
    };
    ports.execution!.assertOutcomeCurrent = (checked, outputs) =>
      assertAcrossCanonicalRead(
        () => {
          if (change === "refusal inside the fence")
            throw new ManagerError("MANAGER_REVIEW_REQUIRED");
          if (outputs[0].digest !== digest(readFileSync(outputPath)))
            throw new ManagerError("MANAGER_RESULT_STALE");
        },
        async () => {
          await new Promise<void>((resolve) => setImmediate(resolve));
          if (change === "rejected canonical read") throw new ManagerError("MANAGER_RESULT_STALE");
          if (change === "output replaced during the canonical read")
            await writeFile(outputPath, "Replaced while the canonical read was outstanding");
          if (change === "approval revoked during the canonical read") revoked = true;
          if (change === "task revised during the canonical read")
            progressTask(store, store.getTask(checked.id, "owner")!, "revised-during-read", {
              state: "in_review",
            });
        },
      );
    try {
      const task = await approve(body);
      const other = (
        await service.handle(
          { action: "propose", managerId, request: "Separate task", proposal: body },
          authority(),
        )
      ).tasks.find((item) => item.id !== task.id)!;
      finishGraph(store.execution.list(task.id)[0]);
      await service.settled();
      const reviewer = store.execution.list(task.id).find((item) => item.role === "reviewer")!;
      expect(packet).toBeDefined();
      expect(reviewer.steps[0].objective).toContain("Verified 2025");
      finishGraph(reviewer);
      await Promise.race([
        held,
        service.settled().then(() => {
          throw new Error(
            `Final validation was not reached: ${JSON.stringify(store.getTask(task.id, "owner")!.task.failure)}`,
          );
        }),
      ]);
      if (change === "output replaced before the fence")
        await writeFile(outputPath, "Replaced after the final output read");
      release();
      await service.settled();
      expect(
        store.getTask(task.id, "owner")!.task.state,
        JSON.stringify(store.getTask(task.id, "owner")!.task.failure),
      ).toBe(state);
      expect(store.getTask(task.id, "owner")!.task.failure?.code).toBe(code);
      expect(store.getTask(other.id, "owner")!.task).toEqual(other);
    } finally {
      release();
      reader.close();
      await reader.settled();
    }
  },
);

test.each([
  { change: "none", log: ["snapshot", "canonical", "outcome", "canonical", "snapshot"] },
  {
    change: "refusal inside the fence",
    log: ["snapshot", "canonical", "outcome"],
    code: "MANAGER_REVIEW_REQUIRED",
  },
  {
    change: "rejected canonical read",
    log: ["snapshot", "canonical"],
    code: "MANAGER_RESULT_STALE",
  },
  {
    change: "outcome replaced during the canonical read",
    log: ["snapshot", "canonical", "outcome"],
    code: "MANAGER_REVIEW_REQUIRED",
  },
  {
    change: "reviewer changed during the outcome read",
    log: ["snapshot", "canonical", "outcome", "canonical"],
    code: "MANAGER_RESULT_STALE",
  },
  {
    change: "output replaced during the canonical read",
    log: ["snapshot", "canonical", "outcome", "canonical", "snapshot"],
    code: "MANAGER_RESULT_STALE",
  },
])("the host outcome fence with $change reads in the order $log", async ({ change, log, code }) => {
  const { evidence, task, reviewer, actor, reads, digest, qualify } = await fencedReview(change);
  try {
    await qualify();
    reads.length = 0;
    const outcome = evidence.assertOutcomeCurrent(
      task,
      task.deliverables,
      {
        attemptId: "fence-attempt",
        resultRevision: 1,
        status: "passed",
        reviewer: reviewer.placement,
        outputDigests: [digest()],
        summary: "Passed",
      },
      actor,
    );
    if (code) await expect(outcome).rejects.toMatchObject({ code });
    else await outcome;
    expect(reads).toEqual(log);
  } finally {
    await evidence.dispose();
  }
});

test.each([
  { change: "none", refused: false },
  { change: "rejected canonical read", refused: true },
  { change: "output replaced during the canonical read", refused: true },
])("review qualification through the host with $change", async ({ change, refused }) => {
  const { evidence, qualify } = await fencedReview(change, { verdict: true });
  try {
    if (refused) await expect(qualify()).rejects.toThrow("MANAGER_REVIEW_REQUIRED");
    else await expect(qualify()).resolves.toMatchObject({ status: "passed" });
  } finally {
    await evidence.dispose();
  }
});

/** A real Manager evidence host over one reviewed output; `change` happens during its reads. */
async function fencedReview(change: string, options: { verdict?: boolean } = {}) {
  const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
  let content = Buffer.from("Verified 2025 and 2026 figures");
  const body = edit();
  body.output.path = "report.md";
  body.steps[0].expectedOutputs = ["report.md"];
  const approved = await approve(body);
  await service.settled();
  const task: ManagerTask = {
    ...store.getTask(approved.id, "owner")!.task,
    state: "in_review",
    resultRevision: 1,
    deliverables: [
      {
        id: "report",
        name: "report.md",
        mimeType: "text/markdown",
        hostId: "host",
        projectId: "project",
        workspaceId: "workspace",
        agentId: "fence-producer",
        path: "report.md",
        fileReference: "scope/report.md",
        revision: sha(content),
        digest: sha(content),
        sizeBytes: content.length,
        availability: "available",
      },
    ],
  };
  const agent = (agentId: string) => ({
    placement: {
      ...placement(agentId),
      hostId: task.proposal.reviewer.hostId,
      projectId: task.proposal.reviewer.projectId,
      workspaceId: task.proposal.reviewer.workspaceId,
      agentId,
    },
    availability: "available" as const,
    conversation: { provider: "claude", nativeId: `native-${agentId}` },
  });
  const reviewer = agent("fence-reviewer");
  const producer = agent("fence-producer");
  const file = () => ({ bytes: content, revision: sha(content) });
  const reads: string[] = [];
  let outcomeReplaced = false;
  let reviewerChanged = false;
  let objective = "";
  let receipt: ManagerReviewInspectionReceipt | undefined;
  let answer = "No verdict is needed to record the committed read position.";
  // One recorded turn: both reviewer reads must see the same completion time.
  const completedAt = new Date().toISOString();
  const evidence = createManagerEvidence({
    runtime: () =>
      ({
        store: {
          hostId: "host",
          requireManager: store.requireManager.bind(store),
          getTask: store.getTask.bind(store),
          execution: {
            getReviewInspectionReceipt: () => receipt,
            getExecutionWitness: () => ({
              agentId: "fence-reviewer",
              hostId: "host",
              messageId: "fence-message",
              turnId: "fence-turn",
              conversation: reviewer.conversation,
              user: { epoch: "e", sequence: 1, itemId: "e:1", textDigest: sha(objective) },
              assistant: {
                epoch: "e",
                sequence: 2,
                itemId: "e:2",
                textDigest: sha(answer),
                text: answer,
              },
              promptDigest: sha(objective),
              objectiveDigest: sha(objective),
              terminal: { turnId: "fence-turn", status: "completed" },
              completedAt,
            }),
          },
        },
        inspect: async (value: { agentId: string }) =>
          value.agentId === "fence-reviewer" ? reviewer : producer,
      }) as never,
    readSources: async () => [],
    assertSourceCurrent: () => {},
    readFile: async () => file(),
    snapshotFile: () => {
      reads.push("snapshot");
      return file();
    },
    canonical: async () => ({
      epoch: "e",
      sequence: 2,
      rows: [
        {
          seq: 1,
          turnId: "fence-turn",
          timestamp: new Date().toISOString(),
          item: { type: "user_message", text: objective, clientMessageId: "fence-message" },
        },
        {
          seq: 2,
          turnId: "fence-turn",
          timestamp: new Date().toISOString(),
          item: { type: "assistant_message", text: answer },
        },
      ],
    }),
    assertCanonicalCurrent: async () => {
      reads.push("canonical");
      if (change === "rejected canonical read" || reviewerChanged)
        throw new ManagerError("MANAGER_RESULT_STALE");
      if (change === "outcome replaced during the canonical read") outcomeReplaced = true;
      if (change === "output replaced during the canonical read")
        content = Buffer.from("Replaced while the canonical read was outstanding");
    },
    checkOutcome: async () => {},
    // Production wires an async check here; its refusal is a rejection, never a synchronous throw.
    assertOutcome: async () => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      reads.push("outcome");
      if (change === "reviewer changed during the outcome read") reviewerChanged = true;
      if (change === "refusal inside the fence" || outcomeReplaced)
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    },
  });
  const actor = authority();
  const prepared = await evidence.prepareReviewObjective(task, "fence-attempt", actor);
  objective = prepared.objective;
  receipt = prepared.inspectionReceipt;
  if (options.verdict)
    answer = JSON.stringify({
      ...createManagerReviewRequest(task, "fence-attempt", receipt),
      verdict: "passed",
      summary: "Verified",
    });
  // The host records the reviewer read position while qualifying, whatever the verdict.
  const qualify = () =>
    evidence.qualifyReview({
      task,
      reviewer,
      producers: [producer],
      queueTask: {
        id: "fence-attempt",
        messageId: "fence-message",
        phase: "completed",
        agentId: "fence-reviewer",
        objective,
      } as never,
      authority: actor,
    });
  return { evidence, task, reviewer, actor, reads, qualify, digest: () => sha(content) };
}

test("native reuse requires the persisted prior source envelope and current approved selection", async () => {
  const first = await approve();
  await service.settled();
  const graph = store.execution.list(first.id)[0];
  const step = graph.steps[0];
  const native = { provider: "codex", nativeId: "exact-native" };
  store.execution.associate(graph.id, step.queueTaskId, {
    ...step.inspection!,
    conversation: native,
  });
  expect(
    store.execution.canReuseConversation(
      step.inspection!.placement.agentId,
      native,
      first.proposal,
      "owner",
    ),
  ).toBe(true);
  expect(
    store.execution.canReuseConversation("unknown-native-owner", native, first.proposal, "owner"),
  ).toBe(false);
  expect(
    store.execution.canReuseConversation(
      step.inspection!.placement.agentId,
      native,
      first.proposal,
      "device:other",
    ),
  ).toBe(false);
  const source = {
    id: "retained-source",
    kind: "local" as const,
    hostId: "host",
    projectId: "project",
    workspaceId: "workspace",
    path: "evidence.md",
    format: "md",
    title: "Evidence",
    selectionRevision: 0,
  };
  const withSource = { ...edit(), sources: [source] };
  const sourced = await approve(withSource);
  await service.settled();
  const sourcedGraph = store.execution.list(sourced.id)[0];
  const sourcedStep = sourcedGraph.steps[0];
  store.execution.associate(sourcedGraph.id, sourcedStep.queueTaskId, {
    ...sourcedStep.inspection!,
    conversation: native,
  });
  const agentId = sourcedStep.inspection!.placement.agentId;
  expect(store.execution.canReuseConversation(agentId, native, sourced.proposal, "owner")).toBe(
    true,
  );
  expect(
    store.execution.canReuseConversation(
      agentId,
      native,
      { ...sourced.proposal, sources: [] },
      "owner",
    ),
  ).toBe(false);
  expect(
    store.execution.canReuseConversation(
      agentId,
      native,
      { ...sourced.proposal, sources: [{ ...source, path: "different.md" }] },
      "owner",
    ),
  ).toBe(false);
  expect(managerDigest(store.execution.get(sourcedGraph.id)!.approvedEnvelope)).toBe(
    managerDigest(sourced.proposal),
  );
});

test("strict coordinator tools expose only narrow operations and fence caller, task and approval authority", async () => {
  let currentCaller = true;
  const catalog = createManagerToolCatalog(
    {
      service,
      assertCallerCurrent: () => {
        if (!currentCaller) throw new ManagerError("MANAGER_ACCESS_DENIED");
      },
      resolveCaller: async (_caller, requestId) => ({
        managerId,
        authority: authority(requestId, "coordinator"),
      }),
    },
    "anchor",
  );
  expect([...catalog.tools.keys()].sort()).toEqual(
    [
      "manager_discover_context",
      "manager_read_selected_sources",
      "manager_propose_task",
      "manager_update_proposal",
      "manager_inspect_tasks",
      "manager_dispatch_approved",
      "manager_cancel_task",
      "manager_adapt_task",
      "manager_repair_task",
    ].sort(),
  );
  for (const name of [
    "manager_approve_task",
    "queue_agent_tasks",
    "list_providers",
    "list_models",
    "create_agent",
    "read_file",
  ])
    await expect(catalog.executeTool(name, {})).rejects.toThrow("MANAGER_ACCESS_DENIED");
  await expect(
    catalog.executeTool("manager_propose_task", {
      requestId: "escape",
      input: {
        action: "propose",
        managerId: "other-manager",
        request: "Borrow another project",
        proposal: edit(),
      },
    }),
  ).rejects.toThrow("MANAGER_SCOPE_INVALID");
  const snapshot = await catalog.executeTool("manager_propose_task", {
    requestId: "tool-proposal",
    input: { action: "propose", managerId, request: "Create spreadsheet", proposal: edit() },
  });
  const task = store.page(managerId, "owner").tasks[0];
  expect(snapshot.structuredContent).toBeDefined();
  expect(task.state).toBe("awaiting_approval");
  await expect(
    catalog.executeTool("manager_dispatch_approved", { requestId: "unapproved", taskId: task.id }),
  ).rejects.toThrow("MANAGER_APPROVAL_REQUIRED");
  expect(ports.execution!.stageSpecialist).not.toHaveBeenCalled();
  currentCaller = false;
  await expect(
    catalog.executeTool("manager_inspect_tasks", { requestId: "cached-catalog" }),
  ).rejects.toThrow("MANAGER_ACCESS_DENIED");
});

test("creator revocation protection requires the exact current admitted queue turn and never protects its revoked approval issuer", async () => {
  const task = await approve();
  await service.settled();
  const graph = store.execution.list(task.id)[0];
  const claimed = queue.store.claim(
    graph.parentId,
    graph.requestId,
    "revocation-lease",
    Date.now(),
    30_000,
  )!;
  const transition = {
    parentId: graph.parentId,
    requestId: graph.requestId,
    taskId: claimed.id,
    token: claimed.lease!.token,
    now: Date.now(),
  };
  queue.store.transition({ ...transition, update: { kind: "initialize" } });
  const running = queue.store.transition({ ...transition, update: { kind: "dispatch" } });
  const agentId = running.agentId;
  let turnCurrent = true;
  expect(
    service.isManagerExecutionRecovery(agentId, {
      turnId: "crash-before-manager-stamp",
      clientMessageId: running.messageId,
    }),
  ).toBe(true);
  expect(
    service.isManagerExecutionRecovery(agentId, {
      turnId: "later-ordinary-turn",
      clientMessageId: "different-ordinary-message",
    }),
  ).toBe(false);
  expect(
    service.isManagerExecutionRecovery("different-agent", {
      turnId: "crash-before-manager-stamp",
      clientMessageId: running.messageId,
    }),
  ).toBe(false);
  expect(service.shouldPreserveRunOnCreatorRevocation(agentId, "creator-A")).toBe(false);
  service.getQueueHooks()!.executionStarted!({
    parentId: graph.parentId,
    requestId: graph.requestId,
    queueTaskId: running.id,
    agentId,
    messageId: running.messageId!,
    turnId: "actual-host-turn",
    assertCurrent: () => {
      authority().assertCurrent();
      if (!turnCurrent) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    },
  });
  expect(service.shouldPreserveRunOnCreatorRevocation(agentId, "creator-A")).toBe(true);
  expect(service.shouldPreserveRunOnCreatorRevocation(agentId, principal.principalId)).toBe(false);
  expect(service.shouldPreserveRunOnCreatorRevocation("unrelated-agent", "creator-A")).toBe(false);
  revoked = true;
  expect(service.shouldPreserveRunOnCreatorRevocation(agentId, "creator-A")).toBe(false);
  revoked = false;
  turnCurrent = false;
  expect(service.shouldPreserveRunOnCreatorRevocation(agentId, "creator-A")).toBe(false);
  turnCurrent = true;
  service.getQueueHooks()!.executionFinished!(agentId, running.messageId!);
  expect(service.shouldPreserveRunOnCreatorRevocation(agentId, "creator-A")).toBe(false);
});
