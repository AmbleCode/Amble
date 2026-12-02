import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ManagerPeerTaskAssociationSchema,
  MANAGER_PEER_PRIVATE_EVIDENCE_BYTES,
  createManagerPeerReviewDispatchSchema,
} from "./manager-peer-evidence.js";

const association = {
  aliasTargetTaskId: "reservation",
  coreTaskId: "actual-native-task",
  coreProposalRevision: 1,
  coreProposalDigest: "a".repeat(64),
  sourceTaskId: "global-source-task",
  sourceProposalRevision: 2,
  sourceProposalDigest: "b".repeat(64),
  sourceEnvelopeDigest: "c".repeat(64),
  associationRevision: 1,
  operationReservationId: "operation",
};

describe("Private peer evidence association carrier", () => {
  it("injects the exact private witness owner into dispatch instead of accepting opaque native labels", () => {
    const owner = z.object({ actualOwnerSentinel: z.literal("committed-native-record") }).strict();
    const packet = createManagerPeerReviewDispatchSchema({
      inspection: z.literal("actual-inspection"),
      witness: owner,
    });
    expect(
      packet.shape.producerWitnesses.safeParse([{ actualOwnerSentinel: "committed-native-record" }])
        .success,
    ).toBe(true);
    expect(
      packet.shape.producerWitnesses.safeParse([{ nativeId: "provider-claimed-label" }]).success,
    ).toBe(false);
    expect(packet.shape.producerWitnesses.safeParse([]).success).toBe(false);
    expect(packet.shape.inspection.safeParse("metadata-only").success).toBe(false);
    expect(packet.shape.producerStepIds.safeParse(["step", "step"]).success).toBe(false);
    expect(packet.shape.producerStepIds.safeParse(["step-a", "step-b"]).success).toBe(true);
  });
  it("retains actual native and source-global task identities separately", () => {
    expect(ManagerPeerTaskAssociationSchema.parse(association)).toEqual(association);
    expect(association.aliasTargetTaskId).not.toBe(association.coreTaskId);
    expect(association.sourceTaskId).not.toBe(association.coreTaskId);
    expect(MANAGER_PEER_PRIVATE_EVIDENCE_BYTES).toBe(1048576);
  });
  it.each(["approved", "credential", "permission", "lastAssistant", "ownerSession"])(
    "refuses undeclared authority/shortcut field %s",
    (field) => {
      expect(
        ManagerPeerTaskAssociationSchema.safeParse({ ...association, [field]: true }).success,
      ).toBe(false);
    },
  );
  it("rejects incomplete aliases, malformed digests and unbounded revisions", () => {
    expect(
      ManagerPeerTaskAssociationSchema.safeParse({ aliasTargetTaskId: "native-task" }).success,
    ).toBe(false);
    expect(
      ManagerPeerTaskAssociationSchema.safeParse({ ...association, coreProposalDigest: "invented" })
        .success,
    ).toBe(false);
    expect(
      ManagerPeerTaskAssociationSchema.safeParse({
        ...association,
        associationRevision: Number.MAX_SAFE_INTEGER + 1,
      }).success,
    ).toBe(false);
  });
});
