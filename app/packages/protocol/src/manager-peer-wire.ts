import { z } from "zod";
import {
  MANAGER_PEER_ADMISSION_BYTES,
  MANAGER_PEER_RESULT_BYTES,
  MANAGER_PEER_PAYLOAD_BYTES,
  ManagerPeerChallengeRequestSchema,
  ManagerPeerChallengeSchema,
  ManagerPeerProofSchema,
  ManagerPeerPayloadSchema,
  ManagerPeerResultSchema,
  ManagerPeerErrorCodeSchema,
} from "./manager-peer.js";
import { MANAGER_PEER_PRIVATE_EVIDENCE_BYTES } from "./manager-peer-evidence.js";

export const MANAGER_PEER_HEADER_BYTES = MANAGER_PEER_ADMISSION_BYTES + 256;
export const MANAGER_PEER_REQUEST_BYTES = MANAGER_PEER_PAYLOAD_BYTES + 256;
export const MANAGER_PEER_RESPONSE_BYTES =
  MANAGER_PEER_RESULT_BYTES + MANAGER_PEER_PRIVATE_EVIDENCE_BYTES + 512;
export const MANAGER_PEER_REVIEW_BYTES =
  MANAGER_PEER_PRIVATE_EVIDENCE_BYTES + MANAGER_PEER_REQUEST_BYTES;
export const ManagerPeerHeaderSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("amble.manager-peer.challenge"),
      request: ManagerPeerChallengeRequestSchema,
    })
    .strict(),
  z.object({ type: z.literal("amble.manager-peer.proof"), proof: ManagerPeerProofSchema }).strict(),
]);
export const ManagerPeerExecuteSchema = z
  .object({
    type: z.literal("amble.manager-peer.execute"),
    payload: ManagerPeerPayloadSchema,
  })
  .strict();
/** Parsed only after native task proof; the host validates the opaque packet with its actual schemas. */
export const ManagerPeerReviewFrameSchema = z
  .object({
    type: z.literal("amble.manager-peer.review"),
    payload: ManagerPeerPayloadSchema.refine(
      (payload) => payload.operation === "acceptReview" || payload.operation === "resumeReview",
    ),
    packet: z.unknown(),
  })
  .strict();
/** Substantive execution and retirement data is parsed only after native task proof. */
export const ManagerPeerExecutionFrameSchema = z
  .object({
    type: z.literal("amble.manager-peer.execution"),
    payload: ManagerPeerPayloadSchema.refine(
      (payload) =>
        ["acceptSubgraph", "resumeSubgraph", "applyExecutionPlan", "retireDelegation"].includes(
          payload.operation,
        ) &&
        payload.execution !== undefined &&
        "packetDigest" in payload &&
        payload.packetDigest !== undefined,
    ),
    packet: z.unknown(),
  })
  .strict();
export const ManagerPeerReplySchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("amble.manager-peer.challenge"),
      challenge: ManagerPeerChallengeSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.manager-peer.admitted"),
      requestId: z.string().min(1).max(256),
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.manager-peer.result"),
      result: ManagerPeerResultSchema,
      packet: z.unknown().optional(),
    })
    .strict(),
  z
    .object({ type: z.literal("amble.manager-peer.denied"), code: ManagerPeerErrorCodeSchema })
    .strict(),
]);
export type ManagerPeerReply = z.infer<typeof ManagerPeerReplySchema>;
