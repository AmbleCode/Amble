import type { ManagerTask } from "@getpaseo/protocol/manager";
import type { ManagerPeerPayload } from "@getpaseo/protocol/manager-peer";
import {
  managerPeerDigest,
  managerPeerEnvelopeDigest,
  ManagerPeerError,
  type ManagerPeerGrant,
} from "../manager-peer/index.js";
import {
  createManagerExecutionReviewPrompt,
  createManagerExecutionReviewRequest,
  type ManagerReviewExecutionContext,
} from "../manager-review/index.js";
import { managerPeerExecutionRef, type ManagerPeerExecutionIdentity } from "./ref.js";
import { managerPeerEffectiveSteps, assertManagerPeerTerminalSet } from "./terminal.js";
import { managerPeerExecutionPacketDigest, parseManagerPeerExecutionControl } from "./packet.js";
import type {
  ManagerPeerExecutionPacket,
  ManagerPeerExecutionDispatch,
  ManagerPeerExecutionPlanPacket,
  ManagerPeerExecutionReviewDispatch,
  ManagerPeerTerminal,
} from "./schema.js";

const deny = (): never => {
  throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
};
export function managerPeerPacketIdentity(
  packet: ManagerPeerExecutionPacket,
): ManagerPeerExecutionIdentity {
  return {
    proposal: packet.sourceTask.proposal,
    generation: packet.execution.generation,
    plan: packet.plan,
  };
}

export function assertManagerPeerExecutionAssociation(packet: ManagerPeerExecutionPacket): void {
  const { binding, association, sourceTask: task } = packet;
  if (
    association.aliasTargetTaskId !== binding.targetTaskId ||
    association.sourceTaskId !== binding.sourceTaskId ||
    association.sourceProposalRevision !== binding.proposalRevision ||
    association.sourceProposalDigest !== binding.proposalDigest ||
    association.sourceEnvelopeDigest !== binding.envelopeDigest ||
    task.id !== binding.sourceTaskId ||
    task.managerId !== binding.sourceManagerId ||
    !task.approved ||
    task.approved.proposalRevision !== binding.proposalRevision ||
    task.approved.proposalDigest !== binding.proposalDigest ||
    task.proposal.revision !== binding.proposalRevision ||
    task.proposal.digest !== binding.proposalDigest ||
    (task.executionGeneration ?? 0) !== packet.execution.generation ||
    managerPeerDigest(managerPeerExecutionRef(managerPeerPacketIdentity(packet))) !==
      managerPeerDigest(packet.execution)
  )
    deny();
  const envelope = {
    version: 1 as const,
    sourceHostId: binding.sourceHostId,
    sourcePin: binding.sourcePin,
    targetHostId: binding.targetHostId,
    targetPin: binding.targetPin,
    targetProjectId: binding.targetProjectId,
    targetWorkspaceId: binding.targetWorkspaceId,
    task: {
      id: task.id,
      managerId: task.managerId,
      request: task.request,
      outcome: task.outcome,
      proposal: task.proposal,
      approved: task.approved!,
    },
  };
  if (managerPeerEnvelopeDigest(envelope) !== binding.envelopeDigest) deny();
  managerPeerEffectiveSteps(managerPeerPacketIdentity(packet));
}

function assertGrant(packet: ManagerPeerExecutionPacket, grant: ManagerPeerGrant): void {
  assertManagerPeerExecutionAssociation(packet);
  if (
    managerPeerDigest(packet.binding) !== managerPeerDigest(grant.binding) ||
    managerPeerDigest(packet.sourceTask.proposal) !==
      managerPeerDigest(grant.enrollment.task.proposal) ||
    ["cancelled", "failed", "proposed", "awaiting_approval", "complete"].includes(
      packet.sourceTask.state,
    )
  )
    deny();
}

function isTarget(
  packet: ManagerPeerExecutionPacket,
  placement: { hostId: string; projectId: string; workspaceId: string },
): boolean {
  return (
    placement.hostId === packet.binding.targetHostId &&
    placement.projectId === packet.binding.targetProjectId &&
    placement.workspaceId === packet.binding.targetWorkspaceId
  );
}

function assertSelectedSteps(
  packet: ManagerPeerExecutionDispatch | ManagerPeerExecutionPlanPacket,
  allLocal: boolean,
): void {
  const identity = managerPeerPacketIdentity(packet);
  const effective = managerPeerEffectiveSteps(identity);
  const local = effective.filter((step) => isTarget(packet, step));
  if (
    (!allLocal && !packet.stepIds.length) ||
    new Set(packet.stepIds).size !== packet.stepIds.length ||
    packet.stepIds.some((id) => !local.some((step) => step.id === id)) ||
    (allLocal && packet.stepIds.length !== local.length)
  )
    deny();
  if (allLocal) {
    // Persisting a projection does not start workers or require future-generation native turns.
    // The native plan owner verifies previous generations and the actual previous-output baseline.
    if (packet.dependencies.length) deny();
    return;
  }
  const needed = new Set(
    effective
      .filter((step) => packet.stepIds.includes(step.id))
      .flatMap((step) => step.dependencyIds)
      .filter((id) => !packet.stepIds.includes(id)),
  );
  assertManagerPeerTerminalSet(packet.dependencies, identity, [...needed]);
  for (const selected of effective.filter((step) => packet.stepIds.includes(step.id))) {
    const hasFailure = packet.dependencies.some(
      (entry) => selected.dependencyIds.includes(entry.stepId) && entry.terminal.kind === "failed",
    );
    const original = identity.proposal.steps.find((step) => step.id === selected.id)!;
    if (hasFailure && original.dependencyFailure !== "continue") deny();
  }
}

export function createManagerPeerExecutionReviewContext(
  identity: ManagerPeerExecutionIdentity,
  terminals: ManagerPeerTerminal[],
): ManagerReviewExecutionContext {
  const steps = managerPeerEffectiveSteps(identity);
  assertManagerPeerTerminalSet(
    terminals,
    identity,
    steps.map((step) => step.id),
  );
  for (const step of steps) {
    const entry = terminals.find((candidate) => candidate.stepId === step.id)!;
    if (
      entry.terminal.kind === "completed" &&
      step.dependencyIds.some(
        (id) => terminals.find((candidate) => candidate.stepId === id)?.terminal.kind === "failed",
      ) &&
      identity.proposal.steps.find((original) => original.id === step.id)!.dependencyFailure !==
        "continue"
    )
      deny();
  }
  return {
    execution: managerPeerExecutionRef(identity),
    steps: steps.map((step) => ({
      stepId: step.id,
      title: step.title,
      status: terminals.find((entry) => entry.stepId === step.id)!.terminal.kind,
      dependencyFailure: identity.proposal.steps.find((original) => original.id === step.id)!
        .dependencyFailure,
    })),
  };
}

export function assertManagerPeerExecutionOutputs(
  task: ManagerTask,
  identity: ManagerPeerExecutionIdentity,
  entries: ManagerPeerTerminal[],
): void {
  const steps = managerPeerEffectiveSteps(identity);
  for (const output of task.deliverables) {
    if (
      output.availability !== "available" ||
      !entries.some((entry) => {
        const step = steps.find((candidate) => candidate.id === entry.stepId);
        return (
          entry.terminal.kind === "completed" &&
          entry.placement.hostId === output.hostId &&
          entry.placement.projectId === output.projectId &&
          entry.placement.workspaceId === output.workspaceId &&
          entry.placement.agentId === output.agentId &&
          step?.expectedOutputs.includes(output.path)
        );
      })
    )
      deny();
  }
}

type SubgraphControl = Extract<
  ManagerPeerPayload,
  { operation: "acceptSubgraph" | "resumeSubgraph" }
>;
type ReviewControl = Extract<ManagerPeerPayload, { operation: "acceptReview" | "resumeReview" }>;
function assertControl(
  packet:
    | ManagerPeerExecutionDispatch
    | ManagerPeerExecutionPlanPacket
    | ManagerPeerExecutionReviewDispatch,
  payload: { execution?: unknown; packetDigest?: string },
): void {
  if (
    !payload.execution ||
    managerPeerDigest(payload.execution) !== managerPeerDigest(packet.execution) ||
    payload.packetDigest !== packet.packetDigest ||
    managerPeerExecutionPacketDigest(packet) !== packet.packetDigest
  )
    deny();
}

export function validateManagerPeerExecutionDispatch(
  value: unknown,
  grant: ManagerPeerGrant,
  payload: SubgraphControl,
): ManagerPeerExecutionDispatch {
  const packet = parseManagerPeerExecutionControl(value);
  if (packet.kind !== "execution-dispatch") return deny();
  assertGrant(packet, grant);
  assertControl(packet, payload);
  assertSelectedSteps(packet, false);
  if (payload.operation === "acceptSubgraph") {
    if (managerPeerDigest(payload.stepIds) !== managerPeerDigest(packet.stepIds)) deny();
  } else if (
    !payload.stepIds.length ||
    new Set(payload.stepIds).size !== payload.stepIds.length ||
    payload.stepIds.some((id) => !packet.stepIds.includes(id))
  )
    deny();
  return packet;
}
export function validateManagerPeerExecutionPlan(
  value: unknown,
  grant: ManagerPeerGrant,
  payload: Extract<ManagerPeerPayload, { operation: "applyExecutionPlan" }>,
): ManagerPeerExecutionPlanPacket {
  const packet = parseManagerPeerExecutionControl(value);
  if (packet.kind !== "execution-plan") return deny();
  assertGrant(packet, grant);
  assertControl(packet, payload);
  assertSelectedSteps(packet, true);
  return packet;
}
export function validateManagerPeerExecutionReviewDispatch(
  value: unknown,
  grant: ManagerPeerGrant,
  payload: ReviewControl,
): ManagerPeerExecutionReviewDispatch {
  const packet = parseManagerPeerExecutionControl(value);
  if (packet.kind !== "execution-review-dispatch") return deny();
  assertGrant(packet, grant);
  assertControl(packet, payload);
  if (
    !isTarget(packet, packet.sourceTask.proposal.reviewer) ||
    packet.attemptId !== payload.attemptId ||
    packet.sourceTask.resultRevision !== payload.resultRevision ||
    packet.inspection.attemptId !== packet.attemptId
  )
    deny();
  const identity = managerPeerPacketIdentity(packet);
  const context = createManagerPeerExecutionReviewContext(identity, packet.producerTerminals);
  assertManagerPeerExecutionOutputs(packet.sourceTask, identity, packet.producerTerminals);
  createManagerExecutionReviewRequest(
    packet.sourceTask,
    packet.attemptId,
    packet.inspection,
    context,
  );
  if (
    createManagerExecutionReviewPrompt(
      packet.sourceTask,
      packet.attemptId,
      packet.inspection,
      context,
    ) !== packet.objective
  )
    deny();
  return packet;
}
