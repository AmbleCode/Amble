import { ManagerTaskSchema } from "@getpaseo/protocol/manager";
import {
  ManagerPeerExecutionDispatchSchema,
  ManagerPeerExecutionPlanSchema,
  ManagerPeerExecutionReviewDispatchSchema,
  managerPeerExecutionPacketDigest,
  managerPeerExecutionRef,
  validateManagerPeerExecutionDispatch,
  validateManagerPeerExecutionPlan,
  validateManagerPeerExecutionReviewDispatch,
  type ManagerPeerExecutionDispatch,
  type ManagerPeerExecutionPlanPacket,
  type ManagerPeerExecutionReviewDispatch,
} from "../manager-peer-execution/index.js";
import type { ManagerPeerAuthority } from "../manager-peer/index.js";
import type { ManagerAuthority } from "./service.js";
import type { ManagerStore, StoredManagerTask } from "./store.js";
import type { ManagerDelegatedPorts } from "./delegation.js";
import { managerEffectiveLocalProjection } from "./delegation.js";
import { assertManagerAdaptation } from "./adaptation.js";
import { managerEffectiveExecution, managerOutputContentDigest } from "./effective-execution.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";
import { requireTask } from "./task-mutations.js";

type Packet =
  | ManagerPeerExecutionDispatch
  | ManagerPeerExecutionPlanPacket
  | ManagerPeerExecutionReviewDispatch;

function parsePacket(packet: Packet): Packet {
  if (packet.kind === "execution-plan") return ManagerPeerExecutionPlanSchema.parse(packet);
  if (packet.kind === "execution-dispatch") return ManagerPeerExecutionDispatchSchema.parse(packet);
  return ManagerPeerExecutionReviewDispatchSchema.parse(packet);
}

function assertAssociation(
  stored: StoredManagerTask,
  packet: Packet,
  peer: ManagerPeerAuthority,
  target: ManagerAuthority,
) {
  const association = stored.delegation;
  if (
    !association ||
    target.origin !== "delegated" ||
    !stored.durablePrincipal ||
    managerDigest(stored.durablePrincipal) !== managerDigest(target.durablePrincipal) ||
    managerDigest(packet.binding) !== managerDigest(peer.grant.binding) ||
    packet.packetDigest !== managerPeerExecutionPacketDigest(packet) ||
    ["cancelled", "complete", "uncertain"].includes(stored.task.state)
  )
    throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
  const native = packet.association;
  if (
    managerDigest([
      native.coreTaskId,
      native.aliasTargetTaskId,
      native.coreProposalRevision,
      native.coreProposalDigest,
      native.associationRevision,
      native.operationReservationId,
    ]) !==
    managerDigest([
      stored.task.id,
      stored.task.id,
      stored.task.proposal.revision,
      stored.task.proposal.digest,
      association.revision,
      association.operationReservationId,
    ])
  )
    throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
  if (
    managerDigest([
      packet.sourceTask.id,
      packet.sourceTask.managerId,
      packet.sourceTask.request,
      packet.sourceTask.outcome,
      packet.sourceTask.proposal,
      packet.sourceTask.approved,
      packet.sourceTask.executionGeneration ?? 0,
    ]) !==
    managerDigest([
      association.binding.sourceTaskId,
      association.binding.sourceManagerId,
      association.enrollment.task.request,
      association.enrollment.task.outcome,
      stored.approvedEnvelope,
      association.enrollment.task.approved,
      packet.execution.generation,
    ])
  )
    throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
  return association;
}

/** Admission of a full original Source plan to an already-associated native Target task. No allocation or dispatch. */
export async function admitManagerDelegatedExecution(
  store: ManagerStore,
  ports: ManagerDelegatedPorts,
  packetValue: Packet,
  peer: ManagerPeerAuthority,
  target: ManagerAuthority,
  assertSettled: (stored: StoredManagerTask) => void,
): Promise<StoredManagerTask> {
  const packet = parsePacket(packetValue);
  if (packet.kind === "execution-plan")
    validateManagerPeerExecutionPlan(packet, peer.grant, {
      operation: "applyExecutionPlan",
      execution: packet.execution,
      packetDigest: packet.packetDigest,
    });
  else if (packet.kind === "execution-dispatch")
    validateManagerPeerExecutionDispatch(packet, peer.grant, {
      operation: "acceptSubgraph",
      stepIds: packet.stepIds,
      execution: packet.execution,
      packetDigest: packet.packetDigest,
    });
  else
    validateManagerPeerExecutionReviewDispatch(packet, peer.grant, {
      operation: "acceptReview",
      attemptId: packet.attemptId,
      resultRevision: packet.sourceTask.resultRevision,
      execution: packet.execution,
      packetDigest: packet.packetDigest,
    });
  const stored = requireTask(store, peer.grant.binding.targetTaskId, target.principalKey);
  const association = assertAssociation(stored, packet, peer, target);
  if (!ports.validateExecution) throw new ManagerError("MANAGER_UNAVAILABLE");
  const execution = managerPeerExecutionRef({
    proposal: stored.approvedEnvelope!,
    generation: packet.execution.generation,
    plan: packet.plan,
  });
  if (managerDigest(execution) !== managerDigest(packet.execution))
    throw new ManagerError("MANAGER_RESULT_STALE");
  if (packet.plan) assertManagerAdaptation(stored.approvedEnvelope!, packet.plan);
  const guard =
    packet.kind === "execution-review-dispatch"
      ? await ports.validateExecutionReview?.(association, packet, target)
      : await ports.validateExecution(association, packet, target);
  if (!guard) throw new ManagerError("MANAGER_UNAVAILABLE");
  let applied = false;
  const current = () => {
    peer.assertCurrent();
    target.assertCurrent();
    guard.assertCurrent();
    ports.assertCurrent(association, target);
    const latest = requireTask(store, stored.task.id, target.principalKey);
    if (
      managerDigest(latest.durablePrincipal) !== managerDigest(stored.durablePrincipal) ||
      (applied
        ? managerDigest(managerEffectiveExecution(latest).execution) !==
          managerDigest(packet.execution)
        : latest.task.revision !== stored.task.revision ||
          managerDigest(latest.delegation) !== managerDigest(association))
    )
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
  };
  current();
  const previous = managerEffectiveExecution(stored);
  if (packet.execution.generation === previous.execution.generation) {
    if (managerDigest(packet.execution) !== managerDigest(previous.execution))
      throw new ManagerError("MANAGER_RESULT_STALE");
    return stored;
  }
  if (!packet.plan || packet.execution.generation < previous.execution.generation)
    throw new ManagerError("MANAGER_RESULT_STALE");
  assertSettled(stored);
  const projection = managerEffectiveLocalProjection(association.enrollment, packet.plan);
  store.mutateTask(
    {
      managerId: stored.task.managerId,
      principalKey: target.principalKey,
      requestId: `manager:${managerDigest([stored.task.id, packet.execution, "apply-plan"])}`,
      assertCurrent: () => {
        current();
        if (!applied) assertSettled(stored);
      },
    },
    { action: "applyDelegatedExecution", execution, plan: packet.plan },
    () => {
      current();
      applied = true;
      return {
        ...stored,
        executionPlan: packet.plan,
        repairContentDigest: managerOutputContentDigest(stored.task.deliverables),
        delegation: { ...association, effective: { execution, projection } },
        task: ManagerTaskSchema.parse({
          ...stored.task,
          executionGeneration: execution.generation,
          revision: stored.task.revision + 1,
          resultRevision: stored.task.resultRevision + 1,
          state: "queued",
          queue: undefined,
          review: undefined,
          failure: undefined,
          deliverables: [],
          updatedAt: new Date().toISOString(),
        }),
      };
    },
  );
  peer.assertCurrent();
  target.assertCurrent();
  guard.assertCurrent();
  return requireTask(store, stored.task.id, target.principalKey);
}
