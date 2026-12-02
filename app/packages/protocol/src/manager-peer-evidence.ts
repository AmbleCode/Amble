import { z } from "zod";
import { ManagerPlacementSchema, ManagerReviewSchema, ManagerTaskSchema } from "./manager.js";
import { ManagerPeerBindingSchema } from "./manager-peer.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/u);
const Revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const MANAGER_PEER_PRIVATE_EVIDENCE_BYTES = 1048576;

/** Actual durable alias association, checked against native host metadata, never inferred from labels. */
export const ManagerPeerTaskAssociationSchema = z
  .object({
    aliasTargetTaskId: Id,
    coreTaskId: Id,
    coreProposalRevision: Revision,
    coreProposalDigest: Digest,
    sourceTaskId: Id,
    sourceProposalRevision: Revision,
    sourceProposalDigest: Digest,
    sourceEnvelopeDigest: Digest,
    associationRevision: Revision,
    operationReservationId: Id,
  })
  .strict();
export type ManagerPeerTaskAssociation = z.infer<typeof ManagerPeerTaskAssociationSchema>;

const ProducerCarrier = z
  .object({
    version: z.literal(1),
    kind: z.literal("producers"),
    binding: ManagerPeerBindingSchema,
    association: ManagerPeerTaskAssociationSchema,
    coreTask: ManagerTaskSchema,
    producerPlacements: z.array(ManagerPlacementSchema).min(1).max(100),
    producerWitnesses: z.array(z.unknown()).min(1).max(100),
    inspection: z.unknown(),
  })
  .strict();
const ReviewCarrier = ProducerCarrier.extend({
  kind: z.literal("review"),
  reviewScope: z.enum(["source-global", "target-subgraph"]),
  reviewedTask: ManagerTaskSchema,
  reviewerPlacement: ManagerPlacementSchema,
  reviewerWitness: z.unknown(),
  committedPrompt: z.string().min(1).max(200000),
  review: ManagerReviewSchema,
}).strict();

/** Opaque private carrier only. The host MUST inject the actual inspection/witness owner schemas below. */
export const ManagerPeerEvidenceCarrierSchema = z.discriminatedUnion("kind", [
  ProducerCarrier,
  ReviewCarrier,
]);
export type ManagerPeerEvidenceCarrier = z.infer<typeof ManagerPeerEvidenceCarrierSchema>;

/** Reuses the unchanged real host owner schemas without a protocol -> server dependency or schema copies. */
export function createManagerPeerEvidencePacketSchema<
  Inspection extends z.ZodType,
  Witness extends z.ZodType,
>(owners: { inspection: Inspection; witness: Witness }) {
  return z.discriminatedUnion("kind", [
    ProducerCarrier.extend({
      inspection: owners.inspection,
      producerWitnesses: z.array(owners.witness).min(1).max(100),
    }),
    ReviewCarrier.extend({
      inspection: owners.inspection,
      producerWitnesses: z.array(owners.witness).min(1).max(100),
      reviewerWitness: owners.witness,
    }),
  ]);
}

const ReviewDispatchCarrier = z
  .object({
    version: z.literal(1),
    kind: z.literal("review-dispatch"),
    binding: ManagerPeerBindingSchema,
    association: ManagerPeerTaskAssociationSchema,
    sourceTask: ManagerTaskSchema,
    producerStepIds: z
      .array(Id)
      .min(1)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length),
    producerPlacements: z.array(ManagerPlacementSchema).min(1).max(100),
    producerWitnesses: z.array(z.unknown()).min(1).max(100),
    attemptId: Id,
    inspection: z.unknown(),
    objective: z.string().min(1).max(64000),
    packetDigest: Digest,
  })
  .strict();
/** Post-proof private transfer. Carrier validation alone never authorizes a review. */
export const ManagerPeerReviewDispatchCarrierSchema = ReviewDispatchCarrier;
export function createManagerPeerReviewDispatchSchema<
  Inspection extends z.ZodType,
  Witness extends z.ZodType,
>(owners: { inspection: Inspection; witness: Witness }) {
  return ReviewDispatchCarrier.extend({
    inspection: owners.inspection,
    producerWitnesses: z.array(owners.witness).min(1).max(100),
  });
}
