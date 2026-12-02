import { z } from "zod";
import { ManagerPeerExecutionRefSchema } from "./manager-peer-execution-ref.js";
export {
  ManagerPeerExecutionRefSchema,
  type ManagerPeerExecutionRef,
} from "./manager-peer-execution-ref.js";
import {
  ManagerDeliverableSchema,
  ManagerProjectContextSchema,
  ManagerReviewSchema,
  ManagerSourceEvidenceSchema,
  ManagerTaskSchema,
  ManagerTaskStateSchema,
} from "./manager.js";

export const MANAGER_PEER_VERSION = 1;
export const MANAGER_PEER_ADMISSION_BYTES = 4096;
export const MANAGER_PEER_PAYLOAD_BYTES = 16384;
export const MANAGER_PEER_ENROLLMENT_BYTES = 1048576;
export const MANAGER_PEER_RESULT_BYTES = 1048576;
export const MANAGER_PEER_CHALLENGE_MS = 5000;
export const MANAGER_PEER_ISSUER_LEASE_MS = 5000;
export const MANAGER_PEER_OUTPUT_CHUNK_BYTES = 524288;
export const MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES = 33554432;

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/u);
const Revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const Bytes32 = z.string().regex(/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/u);
const UniqueIds = z
  .array(Id)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length);

/** Metadata about approval is not authorization. Enrollment verifies its native receipt. */
export const ManagerPeerTaskEnvelopeSchema = ManagerTaskSchema.pick({
  id: true,
  managerId: true,
  request: true,
  outcome: true,
  proposal: true,
})
  .extend({ approved: ManagerTaskSchema.shape.approved.unwrap() })
  .strict()
  .refine(
    (task) =>
      task.approved.proposalRevision === task.proposal.revision &&
      task.approved.proposalDigest === task.proposal.digest,
  );
export type ManagerPeerTaskEnvelope = z.infer<typeof ManagerPeerTaskEnvelopeSchema>;

export const ManagerPeerEnrollmentSchema = z
  .object({
    version: z.literal(1),
    sourceHostId: Id,
    sourcePin: Bytes32,
    targetHostId: Id,
    targetPin: Bytes32,
    targetProjectId: Id,
    targetWorkspaceId: Id,
    task: ManagerPeerTaskEnvelopeSchema,
  })
  .strict()
  .refine((value) => value.sourceHostId !== value.targetHostId);
export type ManagerPeerEnrollment = z.infer<typeof ManagerPeerEnrollmentSchema>;

export const ManagerPeerBindingSchema = z
  .object({
    version: z.literal(1),
    grantId: Id,
    generation: Revision,
    sourceHostId: Id,
    sourcePin: Bytes32,
    targetHostId: Id,
    targetPin: Bytes32,
    sourceTaskId: Id,
    sourceManagerId: Id,
    proposalRevision: Revision,
    proposalDigest: Digest,
    envelopeDigest: Digest,
    resourcesDigest: Digest,
    targetProjectId: Id,
    targetWorkspaceId: Id,
    targetTaskId: Id,
  })
  .strict()
  .refine((value) => value.sourceHostId !== value.targetHostId);
export type ManagerPeerBinding = z.infer<typeof ManagerPeerBindingSchema>;

export const ManagerPeerOperationSchema = z.enum([
  "discover",
  "selectedKnowledge",
  "acceptSubgraph",
  "acceptReview",
  "resumeSubgraph",
  "resumeReview",
  "status",
  "outputContent",
  "outputBytes",
  "reviewEvidence",
  "cancel",
  "issuerLease",
  "associateExecution",
  "applyExecutionPlan",
  "retireDelegation",
]);
export type ManagerPeerOperation = z.infer<typeof ManagerPeerOperationSchema>;

const Admission = {
  version: z.literal(1),
  binding: ManagerPeerBindingSchema,
  operation: ManagerPeerOperationSchema,
  requestId: Id,
  payloadDigest: Digest,
  execution: ManagerPeerExecutionRefSchema.optional(),
};
/** Small admission frames are parsed before the substantive task payload. */
export const ManagerPeerChallengeRequestSchema = z.object(Admission).strict();
export type ManagerPeerChallengeRequest = z.infer<typeof ManagerPeerChallengeRequestSchema>;
export const ManagerPeerChallengeSchema = z
  .object({
    ...Admission,
    challengeId: Id,
    nonce: Bytes32,
    issuedAt: Revision,
    expiresAt: Revision,
  })
  .strict()
  .refine((value) => value.expiresAt - value.issuedAt === MANAGER_PEER_CHALLENGE_MS);
export type ManagerPeerChallenge = z.infer<typeof ManagerPeerChallengeSchema>;
export const ManagerPeerProofSchema = z
  .object({
    ...Admission,
    challengeId: Id,
    mac: Digest,
  })
  .strict();
export type ManagerPeerProof = z.infer<typeof ManagerPeerProofSchema>;

export const ManagerPeerPayloadSchema = z
  .discriminatedUnion("operation", [
    z
      .object({
        operation: z.literal("associateExecution"),
        execution: ManagerPeerExecutionRefSchema,
      })
      .strict(),
    z
      .object({
        operation: z.literal("applyExecutionPlan"),
        execution: ManagerPeerExecutionRefSchema,
        packetDigest: Digest,
      })
      .strict(),
    z
      .object({
        operation: z.literal("retireDelegation"),
        execution: ManagerPeerExecutionRefSchema,
        terminalDigest: Digest,
        packetDigest: Digest,
      })
      .strict(),
    z
      .object({
        operation: z.literal("resumeSubgraph"),
        stepIds: UniqueIds.refine((ids) => ids.length > 0),
        execution: ManagerPeerExecutionRefSchema.optional(),
        packetDigest: Digest.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("resumeReview"),
        attemptId: Id,
        resultRevision: Revision,
        packetDigest: Digest,
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("acceptReview"),
        attemptId: Id,
        resultRevision: Revision,
        packetDigest: Digest,
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("outputBytes"),
        deliverableId: Id,
        offset: z.number().int().nonnegative().max(MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES),
        maxBytes: z.number().int().positive().max(MANAGER_PEER_OUTPUT_CHUNK_BYTES),
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("discover"),
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("selectedKnowledge"),
        sourceIds: UniqueIds.refine((ids) => ids.length > 0 && ids.length <= 12),
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("acceptSubgraph"),
        stepIds: UniqueIds.refine((ids) => ids.length > 0),
        execution: ManagerPeerExecutionRefSchema.optional(),
        packetDigest: Digest.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("status"),
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("outputContent"),
        deliverableIds: UniqueIds.refine((ids) => ids.length > 0 && ids.length <= 12),
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("reviewEvidence"),
        attemptId: Id,
        resultRevision: Revision,
        deliverableIds: UniqueIds.refine((ids) => ids.length > 0 && ids.length <= 12),
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("cancel"),
        reason: z.string().max(1000),
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("issuerLease"),
        execution: ManagerPeerExecutionRefSchema.optional(),
      })
      .strict(),
  ])
  .refine((payload) => {
    if (payload.operation !== "acceptSubgraph" && payload.operation !== "resumeSubgraph")
      return true;
    return (payload.execution === undefined) === (payload.packetDigest === undefined);
  });
export type ManagerPeerPayload = z.infer<typeof ManagerPeerPayloadSchema>;

export const ManagerPeerOutputContentSchema = z
  .object({
    deliverable: ManagerDeliverableSchema,
    format: z.string().min(1).max(256),
    passages: ManagerSourceEvidenceSchema.shape.passages,
    limited: z.boolean(),
    limitations: z.array(z.string().min(1).max(256)).max(20),
    contentDigest: Digest,
  })
  .strict();
export type ManagerPeerOutputContent = z.infer<typeof ManagerPeerOutputContentSchema>;
export const ManagerPeerEvidenceSchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("associated"), taskId: Id, execution: ManagerPeerExecutionRefSchema })
    .strict(),
  z
    .object({
      kind: z.literal("executionPlan"),
      taskId: Id,
      execution: ManagerPeerExecutionRefSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("retired"),
      taskId: Id,
      execution: ManagerPeerExecutionRefSchema,
      terminalDigest: Digest,
    })
    .strict(),
  z
    .object({
      kind: z.literal("bytes"),
      deliverableId: Id,
      revision: Id,
      digest: Digest,
      totalBytes: z.number().int().nonnegative().max(MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES),
      offset: z.number().int().nonnegative().max(MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES),
      bytesBase64: z
        .string()
        .max(699052)
        .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u),
      availability: z.enum(["available", "missing", "denied", "stale"]),
      eof: z.boolean(),
    })
    .strict(),
  z
    .object({ kind: z.literal("discovery"), projects: z.array(ManagerProjectContextSchema).max(1) })
    .strict(),
  z
    .object({ kind: z.literal("knowledge"), sources: z.array(ManagerSourceEvidenceSchema).max(12) })
    .strict(),
  z.object({ kind: z.literal("accepted"), taskId: Id }).strict(),
  z
    .object({
      kind: z.literal("status"),
      taskId: Id,
      taskRevision: Revision,
      resultRevision: Revision,
      state: ManagerTaskStateSchema,
      deliverables: z.array(ManagerDeliverableSchema).max(100),
      review: ManagerReviewSchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("outputs"),
      outputs: z.array(ManagerPeerOutputContentSchema).max(12),
    })
    .strict(),
  z
    .object({
      kind: z.literal("review"),
      review: ManagerReviewSchema,
      inspectionDigest: Digest,
      sourceDigests: z.array(Digest).max(100),
    })
    .strict(),
  z.object({ kind: z.literal("cancelled"), taskId: Id }).strict(),
  z.object({ kind: z.literal("issuerLease"), expiresAt: Revision }).strict(),
]);
export type ManagerPeerEvidence = z.infer<typeof ManagerPeerEvidenceSchema>;
export const ManagerPeerResultSchema = z
  .object({
    version: z.literal(1),
    grantId: Id,
    generation: Revision,
    requestId: Id,
    operation: ManagerPeerOperationSchema,
    targetTaskId: Id,
    reservationId: Id,
    state: z.enum(["completed", "uncertain"]),
    evidence: ManagerPeerEvidenceSchema.optional(),
    execution: ManagerPeerExecutionRefSchema.optional(),
  })
  .strict()
  .refine((value) => (value.state === "completed") === (value.evidence !== undefined));
export type ManagerPeerResult = z.infer<typeof ManagerPeerResultSchema>;
export const ManagerPeerErrorCodeSchema = z.enum([
  "MANAGER_PEER_UNAVAILABLE",
  "MANAGER_PEER_INVALID_REQUEST",
  "MANAGER_PEER_ACCESS_DENIED",
  "MANAGER_PEER_APPROVAL_REQUIRED",
  "MANAGER_PEER_REVOKED",
  "MANAGER_PEER_EXPIRED",
  "MANAGER_PEER_PROOF_INVALID",
  "MANAGER_PEER_REPLAY",
  "MANAGER_PEER_REQUEST_CONFLICT",
  "MANAGER_PEER_STORAGE_FAILED",
  "MANAGER_PEER_SCOPE_INVALID",
  "MANAGER_PEER_EXECUTION_UNCERTAIN",
]);
export type ManagerPeerErrorCode = z.infer<typeof ManagerPeerErrorCodeSchema>;
