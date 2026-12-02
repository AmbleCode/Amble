import { z } from "zod";
import { ManagerPlacementSchema, ManagerTaskSchema } from "./manager.js";
import { ManagerPeerBindingSchema } from "./manager-peer.js";
import { ManagerPeerTaskAssociationSchema } from "./manager-peer-evidence.js";
import {
  ManagerPeerExecutionRefSchema,
  type ManagerPeerExecutionRef,
} from "./manager-peer-execution-ref.js";
export {
  ManagerPeerExecutionRefSchema,
  type ManagerPeerExecutionRef,
} from "./manager-peer-execution-ref.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/u);
const Revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const StepIds = z
  .array(Id)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length);

/** Actual owning core journal identity; a global task ID cannot stand in for a target queue. */
export const ManagerPeerProducerOwnerSchema = z
  .object({
    coreTaskId: Id,
    proposalRevision: Revision,
    proposalDigest: Digest,
    executionGeneration: Revision,
  })
  .strict();
export type ManagerPeerProducerOwner = z.infer<typeof ManagerPeerProducerOwnerSchema>;

const TerminalCarrier = z
  .object({
    stepId: Id,
    owner: ManagerPeerProducerOwnerSchema,
    execution: ManagerPeerExecutionRefSchema,
    placement: ManagerPlacementSchema,
    terminal: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("completed"), witness: z.unknown() }).strict(),
      z.object({ kind: z.literal("failed"), receipt: z.unknown() }).strict(),
    ]),
  })
  .strict();
export const ManagerPeerTerminalCarrierSchema = TerminalCarrier;

const ExecutionCarrier = z
  .object({
    version: z.literal(1),
    kind: z.literal("execution-dispatch"),
    binding: ManagerPeerBindingSchema,
    association: ManagerPeerTaskAssociationSchema,
    sourceTask: ManagerTaskSchema,
    execution: ManagerPeerExecutionRefSchema,
    plan: z.unknown().optional(),
    stepIds: StepIds.refine((ids) => ids.length > 0),
    dependencies: z.array(TerminalCarrier).max(100),
    packetDigest: Digest,
  })
  .strict();
export const ManagerPeerExecutionDispatchCarrierSchema = ExecutionCarrier;

interface PlanIdentity {
  generation: number;
  proposalRevision: number;
  proposalDigest: string;
}

function hasMatchingPlan(packet: {
  execution: ManagerPeerExecutionRef;
  plan?: PlanIdentity;
  sourceTask: z.infer<typeof ManagerTaskSchema>;
}): boolean {
  if (packet.execution.generation === 0) return packet.plan === undefined;
  return (
    packet.plan !== undefined &&
    packet.plan.generation === packet.execution.generation &&
    packet.plan.proposalRevision === packet.sourceTask.proposal.revision &&
    packet.plan.proposalDigest === packet.sourceTask.proposal.digest
  );
}

/** Generic carriers are data only. Host composition injects the unchanged native owner guards. */
export function createManagerPeerTerminalSchema<
  Witness extends z.ZodType,
  Failure extends z.ZodType,
>(owners: { witness: Witness; failure: Failure }) {
  return TerminalCarrier.extend({
    terminal: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("completed"), witness: owners.witness }).strict(),
      z.object({ kind: z.literal("failed"), receipt: owners.failure }).strict(),
    ]),
  }).refine((entry) => entry.owner.executionGeneration === entry.execution.generation);
}

/** This parser does not certify native ownership, approval, plan digest or current authority. */
export function createManagerPeerExecutionDispatchSchema<
  Plan extends z.ZodType<PlanIdentity>,
  Witness extends z.ZodType,
  Failure extends z.ZodType,
>(owners: { plan: Plan; witness: Witness; failure: Failure }) {
  return ExecutionCarrier.extend({
    plan: owners.plan.optional(),
    dependencies: z.array(createManagerPeerTerminalSchema(owners)).max(100),
  }).refine(hasMatchingPlan);
}

const PlanCarrier = ExecutionCarrier.extend({
  kind: z.literal("execution-plan"),
  stepIds: StepIds,
}).strict();
export const ManagerPeerExecutionPlanCarrierSchema = PlanCarrier;

/** Applying a plan persists an effective projection; it is not permission to start a worker. */
export function createManagerPeerExecutionPlanSchema<
  Plan extends z.ZodType<PlanIdentity>,
  Witness extends z.ZodType,
  Failure extends z.ZodType,
>(owners: { plan: Plan; witness: Witness; failure: Failure }) {
  return PlanCarrier.extend({
    plan: owners.plan,
    dependencies: z.array(createManagerPeerTerminalSchema(owners)).max(100),
  }).refine((packet) => packet.execution.generation > 0 && hasMatchingPlan(packet));
}

const ExecutionReviewCarrier = ExecutionCarrier.omit({ stepIds: true, dependencies: true }).extend({
  kind: z.literal("execution-review-dispatch"),
  producerTerminals: z.array(TerminalCarrier).min(1).max(100),
  attemptId: Id,
  inspection: z.unknown(),
  objective: z.string().min(1).max(64000),
});
export const ManagerPeerExecutionReviewDispatchCarrierSchema = ExecutionReviewCarrier;

export function createManagerPeerExecutionReviewDispatchSchema<
  Plan extends z.ZodType<PlanIdentity>,
  Witness extends z.ZodType,
  Failure extends z.ZodType,
  Inspection extends z.ZodType,
>(owners: { plan: Plan; witness: Witness; failure: Failure; inspection: Inspection }) {
  return ExecutionReviewCarrier.extend({
    plan: owners.plan.optional(),
    producerTerminals: z.array(createManagerPeerTerminalSchema(owners)).min(1).max(100),
    inspection: owners.inspection,
  }).refine(hasMatchingPlan);
}

const RetirementCarrier = ExecutionCarrier.omit({ stepIds: true, dependencies: true, plan: true })
  .extend({
    kind: z.literal("retirement"),
    targetExecution: ManagerPeerExecutionRefSchema,
    terminal: z.unknown(),
  })
  .strict();
export const ManagerPeerRetirementCarrierSchema = RetirementCarrier;

/** The native Source terminal CAS owner supplies the receipt; wire state alone proves nothing. */
export function createManagerPeerRetirementSchema<Terminal extends z.ZodType>(owners: {
  terminal: Terminal;
}) {
  return RetirementCarrier.extend({ terminal: owners.terminal }).refine((packet) =>
    ["complete", "cancelled"].includes(packet.sourceTask.state),
  );
}

const ExecutionEvidenceCarrier = ExecutionCarrier.omit({
  stepIds: true,
  dependencies: true,
  packetDigest: true,
}).extend({
  kind: z.literal("execution-producers"),
  coreTask: ManagerTaskSchema,
  producerTerminals: z.array(TerminalCarrier).min(1).max(100),
  inspection: z.unknown(),
});
const ExecutionReviewEvidenceCarrier = ExecutionEvidenceCarrier.extend({
  kind: z.literal("execution-review"),
  reviewerPlacement: ManagerPlacementSchema,
  reviewerWitness: z.unknown(),
  committedPrompt: z.string().min(1).max(200000),
  review: ManagerTaskSchema.shape.review.unwrap(),
});
export const ManagerPeerExecutionEvidenceCarrierSchema = z.discriminatedUnion("kind", [
  ExecutionEvidenceCarrier,
  ExecutionReviewEvidenceCarrier,
]);

export function createManagerPeerExecutionEvidenceSchema<
  Plan extends z.ZodType<PlanIdentity>,
  Witness extends z.ZodType,
  Failure extends z.ZodType,
  Inspection extends z.ZodType,
>(owners: { plan: Plan; witness: Witness; failure: Failure; inspection: Inspection }) {
  const owned = {
    plan: owners.plan.optional(),
    producerTerminals: z.array(createManagerPeerTerminalSchema(owners)).min(1).max(100),
    inspection: owners.inspection,
  };
  return z
    .discriminatedUnion("kind", [
      ExecutionEvidenceCarrier.extend(owned),
      ExecutionReviewEvidenceCarrier.extend({ ...owned, reviewerWitness: owners.witness }),
    ])
    .refine(hasMatchingPlan);
}
