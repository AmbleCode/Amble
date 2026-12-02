import { createHash } from "node:crypto";
import {
  assertManagerAdaptation,
  managerDigest,
  ManagerError,
  type ManagerAuthority,
  type ManagerExecutionPorts,
  type ManagerExecutionPlan,
  type ManagerAdaptationAdmission,
} from "../manager/index.js";
import type {
  ManagerResourceSelection,
  ManagerDeliverable,
  ManagerTask,
} from "@getpaseo/protocol/manager";
import type { createLocalManagerHost, LocalManagerPorts } from "./local.js";

type Host = ReturnType<typeof createLocalManagerHost>;

function assertOutput(output: ManagerDeliverable, file: { revision: string; bytes: Uint8Array }) {
  if (
    file.revision !== output.revision ||
    file.bytes.length !== output.sizeBytes ||
    createHash("sha256").update(file.bytes).digest("hex") !== output.digest
  )
    throw new ManagerError("MANAGER_RESULT_STALE");
}

function taskBody(task: ManagerTask) {
  const { updatedAt: _updatedAt, ...body } = task;
  return body;
}

/** Repair admission composes local owners and fresh, task-bound foreign observations. */
export function createManagerAdaptation(ports: {
  hostId: string;
  host(): Host;
  assertResource(resource: ManagerResourceSelection, authority: ManagerAuthority): void;
  peers?(): LocalManagerPorts["peers"];
}): NonNullable<ManagerExecutionPorts["adaptation"]> {
  return {
    async validate({ task, plan, admission }, authority) {
      const host = ports.host();
      const original = structuredClone(task);
      const expectedPlan = structuredClone(plan);
      const captured = host.service.getEffectiveExecution(task.id, authority);
      const originalOwner = host.store.getTask(task.id, authority.principalKey);
      const ownerDigest = (record: typeof originalOwner) =>
        managerDigest([record?.approvedEnvelope, record?.durablePrincipal, record?.authorityKey]);
      const expectedOwner = ownerDigest(originalOwner);
      assertManagerAdaptation(captured.approvedEnvelope, plan);
      const manager = host.store.requireManager(task.managerId, authority.principalKey).identity;
      const taskDigest = managerDigest(task);
      await host.authorizeData({
        manager,
        task,
        proposal: captured.approvedEnvelope,
        authority,
        purpose: "execute",
      });
      captured.assertCurrent();
      const localOutputs = task.deliverables.filter(
        (output) => output.hostId === ports.hostId && output.availability === "available",
      );
      for (const output of localOutputs) {
        const file = await host.files.readFile(output, authority, Math.max(output.sizeBytes, 1));
        captured.assertCurrent();
        assertOutput(output, file);
      }
      const foreign =
        task.proposal.projects.some((project) => project.hostId !== ports.hostId) ||
        task.proposal.sources.some((source) => source.hostId !== ports.hostId) ||
        task.deliverables.some((output) => output.hostId !== ports.hostId);
      const peers = ports.peers?.();
      const remote = foreign
        ? await captureForeignExecution(
            peers,
            task,
            authority,
            expectedPlan,
            captured.plan,
            admission,
          )
        : undefined;
      const assertLocalNativeCurrent = () => {
        authority.assertCurrent();
        authority.assertScope(manager.scope);
        for (const project of task.proposal.projects.filter(
          (value) => value.hostId === ports.hostId,
        ))
          host.files.assertPlacement({ ...project, path: "." }, authority);
        for (const allocation of [...expectedPlan.steps, task.proposal.reviewer].filter(
          (value) => value.hostId === ports.hostId,
        ))
          ports.assertResource(allocation.resource, authority);
        for (const source of task.proposal.sources.filter(
          (value) => value.hostId === ports.hostId,
        )) {
          const evidence = task.proposal.sourceEvidence.find(
            (value) => value.sourceId === source.id,
          );
          if (!evidence) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
          host.assertSourceCurrent(source, evidence, authority, task);
        }
        for (const output of localOutputs)
          assertOutput(
            output,
            host.files.snapshotFile(output, authority, Math.max(output.sizeBytes, 1)),
          );
        authority.assertCurrent();
      };
      const assertCurrent = () => {
        captured.assertCurrent();
        if (managerDigest(host.store.getTask(task.id, authority.principalKey)?.task) !== taskDigest)
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        if (
          !admission &&
          captured.plan &&
          managerDigest(host.store.getTask(task.id, authority.principalKey)?.executionPlan) !==
            managerDigest(expectedPlan)
        )
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        assertLocalNativeCurrent();
        for (const source of task.proposal.sources.filter(
          (value) => value.hostId !== ports.hostId,
        )) {
          const evidence = task.proposal.sourceEvidence.find(
            (value) => value.sourceId === source.id,
          );
          if (!evidence) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
          host.assertSourceCurrent(source, evidence, authority, task);
        }
        remote?.assertCurrent();
      };
      const assertAppliedCurrent = () => {
        if (!admission) throw new ManagerError("MANAGER_UNAVAILABLE");
        const actual = host.store.getTask(task.id, authority.principalKey);
        const current = host.service.getEffectiveExecution(task.id, authority);
        current.assertCurrent();
        if (
          !actual ||
          ownerDigest(actual) !== expectedOwner ||
          managerDigest([actual.executionPlan]) !== managerDigest([expectedPlan]) ||
          managerDigest(taskBody(actual.task)) !==
            managerDigest(
              taskBody({
                ...original,
                revision: original.revision + 1,
                resultRevision: original.resultRevision + 1,
                executionGeneration: expectedPlan.generation,
                state: "queued",
                queue: undefined,
                review: undefined,
                failure: undefined,
              }),
            )
        )
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        assertLocalNativeCurrent();
        remote?.assertAppliedCurrent?.();
      };
      assertCurrent();
      return { assertCurrent, assertAppliedCurrent };
    },
  };
}

async function captureForeignExecution(
  peers: LocalManagerPorts["peers"],
  task: ManagerTask,
  authority: ManagerAuthority,
  plan: ManagerExecutionPlan,
  installedPlan: ManagerExecutionPlan | undefined,
  admission?: ManagerAdaptationAdmission,
): Promise<{ assertCurrent(): void; assertAppliedCurrent?(): void }> {
  if (admission) {
    if (!peers?.captureAdaptation) throw new ManagerError("MANAGER_UNAVAILABLE");
    const captured = await peers.captureAdaptation(task, authority, plan, admission);
    if (typeof captured.assertAppliedCurrent !== "function")
      throw new ManagerError("MANAGER_UNAVAILABLE");
    return captured;
  }
  // Ordinary dispatch revalidation proves the already committed plan and grants no CAS phase.
  if (
    !installedPlan ||
    managerDigest(installedPlan) !== managerDigest(plan) ||
    task.executionGeneration !== plan.generation ||
    !peers?.captureExecutionCurrent
  )
    throw new ManagerError("MANAGER_UNAVAILABLE");
  return peers.captureExecutionCurrent(task, authority, plan);
}
