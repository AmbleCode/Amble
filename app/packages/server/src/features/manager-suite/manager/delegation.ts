import { z } from "zod";
import {
  ManagerProposalSchema,
  type ManagerIdentity,
  type ManagerTask,
  type ManagerDeliverable,
} from "@getpaseo/protocol/manager";
import {
  ManagerPeerBindingSchema,
  ManagerPeerEnrollmentSchema,
} from "@getpaseo/protocol/manager-peer";
import type { ManagerPeerAuthority } from "../manager-peer/index.js";
import { managerPeerEnvelopeDigest, managerPeerResourcesDigest } from "../manager-peer/index.js";
import type { ManagerAuthority, ManagerPlacementInspection } from "./service.js";
import type { ManagerDurablePrincipal } from "./execution-types.js";
import { ManagerError } from "./errors.js";
import { managerDigest } from "./digest.js";
import type { ManagerPeerReviewDispatch } from "../manager-peer-evidence/index.js";
import { ManagerPeerExecutionRefSchema } from "@getpaseo/protocol/manager-peer-execution-ref";
import type { ManagerExecutionPlan } from "./execution-plan/index.js";
import type {
  ManagerPeerExecutionDispatch,
  ManagerPeerExecutionPlanPacket,
  ManagerPeerExecutionReviewDispatch,
  ManagerPeerTerminal,
} from "../manager-peer-execution/index.js";

/** Execution-only projection. No replacement reviewer, output, digest or approval is synthesized. */
export const ManagerLocalProjectionSchema = ManagerProposalSchema.pick({
  projects: true,
  sources: true,
  sourceEvidence: true,
  manifestRevision: true,
  steps: true,
  limits: true,
}).extend({ steps: ManagerProposalSchema.shape.steps.element.array().max(100) });
export type ManagerLocalProjection = z.infer<typeof ManagerLocalProjectionSchema>;
export const ManagerDelegationSchema = z
  .object({
    version: z.literal(1),
    binding: ManagerPeerBindingSchema,
    enrollment: ManagerPeerEnrollmentSchema,
    operationReservationId: z.string().min(1).max(256),
    revision: z.number().int().positive(),
    projection: ManagerLocalProjectionSchema,
    effective: z
      .object({
        execution: ManagerPeerExecutionRefSchema,
        projection: ManagerLocalProjectionSchema,
      })
      .strict()
      .optional(),
  })
  .strict();
export type ManagerDelegation = z.infer<typeof ManagerDelegationSchema>;

export interface ManagerDelegatedPorts {
  /** Exact full global plan/current enrolled local capabilities and original target actor. No new human approval is inferred. */
  validateExecution?(
    association: ManagerDelegation,
    packet: ManagerPeerExecutionDispatch | ManagerPeerExecutionPlanPacket,
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  validateExecutionReview?(
    association: ManagerDelegation,
    packet: ManagerPeerExecutionReviewDispatch,
    authority: ManagerAuthority,
  ): Promise<{ producers: ManagerPlacementInspection[]; assertCurrent(): void }>;
  executionDependencies?(
    association: ManagerDelegation,
    stepIds: string[],
    terminals: ManagerPeerTerminal[],
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  /** Restores the ORIGINAL target human principal and current source lease, never the source human's credentials. */
  restoreAuthority(
    association: ManagerDelegation,
    principal: ManagerDurablePrincipal,
    manager: ManagerIdentity,
  ): Promise<ManagerAuthority>;
  /** Actual current target source/resource/placement readers; the immutable global envelope is not local authority. */
  validate(
    association: ManagerDelegation,
    task: ManagerTask,
    authority: ManagerAuthority,
  ): Promise<void>;
  inspectResult(
    association: ManagerDelegation,
    task: ManagerTask,
    producers: ManagerPlacementInspection[],
    authority: ManagerAuthority,
  ): Promise<ManagerDeliverable[]>;
  /** Scoped metadata delivery must redact every foreign/withdrawn source passage. */
  delivery(
    association: ManagerDelegation,
    task: ManagerTask,
    authority: ManagerAuthority,
  ): Promise<ManagerTask>;
  /** Host-owned cleanup of ONLY the captured graph run when its lease disappears. No expired grant is revived. */
  interruptSuspended(
    association: ManagerDelegation,
    run: { taskId: string; agentId: string; clientMessageId: string },
  ): Promise<void>;
  /** Current source-global prepared packet and producer native identities, fenced at queue admission as well as acceptance. */
  validateReview(
    association: ManagerDelegation,
    packet: ManagerPeerReviewDispatch,
    authority: ManagerAuthority,
  ): Promise<{ producers: ManagerPlacementInspection[]; assertCurrent(): void }>;
  /** Re-read source receipts for every original dependency, including dependencies in another queue batch. */
  dependencies(
    association: ManagerDelegation,
    stepIds: string[],
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  /** Required synchronous lease, principal, association, selected-source and resource fence after all awaits. */
  assertCurrent(association: ManagerDelegation, authority: ManagerAuthority): void;
}

export function managerEffectiveLocalProjection(
  enrollment: ManagerDelegation["enrollment"],
  plan?: ManagerExecutionPlan,
): ManagerLocalProjection {
  const original = managerLocalProjection(enrollment);
  const steps = plan?.steps ?? enrollment.task.proposal.steps;
  return ManagerLocalProjectionSchema.parse({
    ...original,
    steps: steps.filter(
      (step) =>
        step.hostId === enrollment.targetHostId &&
        step.projectId === enrollment.targetProjectId &&
        step.workspaceId === enrollment.targetWorkspaceId,
    ),
  });
}

export function managerDelegatedProjection(association: ManagerDelegation): ManagerLocalProjection {
  return association.effective?.projection ?? association.projection;
}

export function managerLocalProjection(
  enrollment: ManagerDelegation["enrollment"],
): ManagerLocalProjection {
  const matches = (value: { hostId: string; projectId: string; workspaceId: string }) =>
    value.hostId === enrollment.targetHostId &&
    value.projectId === enrollment.targetProjectId &&
    value.workspaceId === enrollment.targetWorkspaceId;
  const proposal = enrollment.task.proposal;
  return ManagerLocalProjectionSchema.parse({
    projects: proposal.projects.filter(matches),
    sources: proposal.sources.filter(matches),
    sourceEvidence: proposal.sourceEvidence.filter(matches),
    manifestRevision: proposal.manifestRevision,
    steps: proposal.steps.filter(matches),
    limits: proposal.limits,
  });
}

/** This private entry is called only by the host's proof-admitted peer composition. */
export function createManagerDelegation(
  peer: ManagerPeerAuthority,
  target: ManagerAuthority,
  hostId: string,
): ManagerDelegation {
  peer.assertCurrent();
  target.assertCurrent();
  const { binding, enrollment, receipt, state } = peer.grant;
  if (
    state !== "active" ||
    target.origin !== "delegated" ||
    !target.durablePrincipal ||
    target.durablePrincipal.principalKey !== target.principalKey ||
    target.durablePrincipal.principalId !== receipt.targetPrincipal.principalId ||
    binding.targetHostId !== hostId ||
    enrollment.targetHostId !== hostId ||
    binding.sourceTaskId !== enrollment.task.id ||
    binding.sourceManagerId !== enrollment.task.managerId ||
    binding.proposalRevision !== enrollment.task.proposal.revision ||
    binding.proposalDigest !== enrollment.task.proposal.digest ||
    binding.envelopeDigest !== managerPeerEnvelopeDigest(enrollment) ||
    binding.resourcesDigest !== managerPeerResourcesDigest(enrollment)
  )
    throw new ManagerError("MANAGER_ACCESS_DENIED");
  return ManagerDelegationSchema.parse({
    version: 1,
    binding,
    enrollment,
    operationReservationId: peer.reservationId,
    revision: 1,
    projection: managerLocalProjection(enrollment),
  });
}

export function assertManagerDelegation(association: ManagerDelegation, hostId: string): void {
  if (
    association.binding.targetHostId !== hostId ||
    association.binding.envelopeDigest !== managerPeerEnvelopeDigest(association.enrollment) ||
    association.binding.resourcesDigest !== managerPeerResourcesDigest(association.enrollment) ||
    managerDigest(association.projection) !==
      managerDigest(managerLocalProjection(association.enrollment))
  )
    throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
}
