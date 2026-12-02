import { z } from "zod";
import {
  ManagerPeerBindingSchema,
  ManagerPeerEnrollmentSchema,
  ManagerPeerErrorCodeSchema,
} from "./manager-peer.js";
import {
  ManagerProjectContextSchema,
  ManagerResourceSelectionSchema,
  ManagerLimitsSchema,
  ManagerSourceEvidenceSchema,
} from "./manager.js";
import { OwnerConnectionOfferSchema } from "./owner-lan.js";
import {
  RemoteOfferSchema,
  AuthenticatedOwnerLanOfferSchema,
  OwnerOverlayOfferSchema,
} from "./remote-access.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/u);
const Pin = z.string().regex(/^[A-Za-z0-9+/]{43}=$/u);
const Reference = z.object({ principalId: Id, generation: Id }).strict();
export const ManagerPeerRouteSchema = z
  .object({
    offer: OwnerConnectionOfferSchema,
    relayOffer: RemoteOfferSchema.optional(),
    lanOffer: AuthenticatedOwnerLanOfferSchema.optional(),
    overlayOffer: OwnerOverlayOfferSchema.optional(),
  })
  .strict();
export type ManagerPeerRoute = z.infer<typeof ManagerPeerRouteSchema>;
/** Target-issued on the original paired human session, never on the peer execution socket. */
export const ManagerEnrollmentChallengeSchema = z
  .object({
    version: z.literal(1),
    id: Id,
    nonce: Pin,
    sourceHostId: Id,
    sourcePin: Pin,
    sourceTaskId: Id,
    proposalDigest: Digest,
    targetHostId: Id,
    targetPin: Pin,
    targetProjectId: Id,
    targetWorkspaceId: Id,
    targetPrincipal: Reference,
    issuedAt: z.number().int().nonnegative(),
    expiresAt: z.number().int().nonnegative(),
  })
  .strict();
export type ManagerEnrollmentChallenge = z.infer<typeof ManagerEnrollmentChallengeSchema>;
export const ManagerEnrollmentProofSchema = z
  .object({
    challenge: ManagerEnrollmentChallengeSchema,
    enrollment: ManagerPeerEnrollmentSchema,
    sourceIssuer: Reference,
    mac: Digest,
  })
  .strict();
export type ManagerEnrollmentProof = z.infer<typeof ManagerEnrollmentProofSchema>;
export const ManagerPeerCatalogueSchema = z
  .object({
    hostId: Id,
    publicPin: Pin,
    projects: z.array(ManagerProjectContextSchema).max(100),
    resources: z.array(ManagerResourceSelectionSchema).max(100),
    limits: ManagerLimitsSchema,
    incomplete: z.boolean(),
    readAt: z.string().datetime(),
  })
  .strict();
export type ManagerPeerCatalogue = z.infer<typeof ManagerPeerCatalogueSchema>;
export const ManagerPeerManagementInputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pendingEnrollments") }).strict(),
  z.object({ action: z.literal("catalogue") }).strict(),
  z
    .object({ action: z.literal("selectedKnowledge"), sourceIds: z.array(Id).min(1).max(12) })
    .strict(),
  z
    .object({
      action: z.literal("challenge"),
      sourceHostId: Id,
      sourcePin: Pin,
      sourceTaskId: Id,
      proposalDigest: Digest,
      targetProjectId: Id,
      targetWorkspaceId: Id,
    })
    .strict(),
  z
    .object({ action: z.literal("proveEnrollment"), challenge: ManagerEnrollmentChallengeSchema })
    .strict(),
  z.object({ action: z.literal("enroll"), proof: ManagerEnrollmentProofSchema }).strict(),
  z.object({ action: z.literal("lookupEnrollment"), proof: ManagerEnrollmentProofSchema }).strict(),
  z
    .object({
      action: z.literal("saveLink"),
      binding: ManagerPeerBindingSchema,
      route: ManagerPeerRouteSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("saveCatalogue"),
      catalogue: ManagerPeerCatalogueSchema,
      route: ManagerPeerRouteSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("saveKnowledge"),
      knowledgeRequestId: Id,
      targetHostId: Id,
      evidence: z.array(ManagerSourceEvidenceSchema).max(12),
    })
    .strict(),
  z.object({ action: z.literal("withdraw"), targetHostId: Id }).strict(),
]);
export type ManagerPeerManagementInput = z.infer<typeof ManagerPeerManagementInputSchema>;
export const ManagerPeerManagementResultSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("pending"),
      sourceHostId: Id,
      sourcePin: Pin,
      targets: z
        .array(
          z
            .object({
              taskId: Id,
              managerId: Id,
              proposalDigest: Digest,
              targetHostId: Id,
              targetProjectId: Id,
              targetWorkspaceId: Id,
            })
            .strict(),
        )
        .max(100),
      knowledge: z
        .array(
          z
            .object({ requestId: Id, targetHostId: Id, sourceIds: z.array(Id).min(1).max(12) })
            .strict(),
        )
        .max(100),
    })
    .strict(),
  z.object({ kind: z.literal("catalogue"), catalogue: ManagerPeerCatalogueSchema }).strict(),
  z
    .object({
      kind: z.literal("knowledge"),
      evidence: z.array(ManagerSourceEvidenceSchema).max(12),
    })
    .strict(),
  z.object({ kind: z.literal("challenge"), challenge: ManagerEnrollmentChallengeSchema }).strict(),
  z.object({ kind: z.literal("proof"), proof: ManagerEnrollmentProofSchema }).strict(),
  z.object({ kind: z.literal("binding"), binding: ManagerPeerBindingSchema }).strict(),
  z.object({ kind: z.literal("saved") }).strict(),
  z.object({ kind: z.literal("absent") }).strict(),
  z.object({ kind: z.literal("denied"), code: ManagerPeerErrorCodeSchema }).strict(),
]);
export type ManagerPeerManagementResult = z.infer<typeof ManagerPeerManagementResultSchema>;
export const ManagerPeerManagementRequestSchema = z
  .object({
    type: z.literal("manager.peer.request"),
    requestId: Id,
    input: ManagerPeerManagementInputSchema,
  })
  .strict();
export const ManagerPeerManagementResponseSchema = z
  .object({
    type: z.literal("manager.peer.response"),
    payload: z.object({ requestId: Id, result: ManagerPeerManagementResultSchema }).strict(),
  })
  .strict();
