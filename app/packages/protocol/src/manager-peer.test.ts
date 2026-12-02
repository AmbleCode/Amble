import { describe, expect, it } from "vitest";
import {
  ManagerPeerBindingSchema,
  ManagerPeerChallengeRequestSchema,
  ManagerPeerChallengeSchema,
  ManagerPeerPayloadSchema,
  ManagerPeerProofSchema,
  ManagerPeerResultSchema,
} from "./manager-peer.js";

const binding = {
  version: 1,
  grantId: "grant",
  generation: 1,
  sourceHostId: "source",
  targetHostId: "target",
  sourcePin: "A".repeat(43) + "=",
  targetPin: "B".repeat(42) + "A=",
  sourceTaskId: "source-task",
  sourceManagerId: "manager",
  targetTaskId: "target-task",
  proposalRevision: 1,
  proposalDigest: "a".repeat(64),
  envelopeDigest: "b".repeat(64),
  resourcesDigest: "c".repeat(64),
  targetProjectId: "project",
  targetWorkspaceId: "workspace",
};
const admission = {
  version: 1,
  binding,
  requestId: "request",
  operation: "status",
  payloadDigest: "d".repeat(64),
};

describe("Manager task-only peer schemas", () => {
  it("bounds actual output-byte addressing and never accepts a filesystem path", () => {
    const payload = {
      operation: "outputBytes",
      deliverableId: "output",
      offset: 0,
      maxBytes: 524288,
    };
    expect(ManagerPeerPayloadSchema.parse(payload)).toEqual(payload);
    for (const maxBytes of [0, -1, 524289, 1.5])
      expect(ManagerPeerPayloadSchema.safeParse({ ...payload, maxBytes }).success).toBe(false);
    for (const offset of [-1, 33554433, 0.5])
      expect(ManagerPeerPayloadSchema.safeParse({ ...payload, offset }).success).toBe(false);
    expect(ManagerPeerPayloadSchema.safeParse({ ...payload, path: "../private" }).success).toBe(
      false,
    );
    expect(
      ManagerPeerPayloadSchema.safeParse({
        operation: "acceptReview",
        attemptId: "attempt",
        resultRevision: 2,
        packetDigest: "e".repeat(64),
        sourceTask: {},
      }).success,
    ).toBe(false);
  });
  it("keeps tiny admission separate from the substantive payload and credentials", () => {
    expect(ManagerPeerChallengeRequestSchema.parse(admission)).toEqual(admission);
    for (const field of ["payload", "approval", "ownerCredential", "principal", "permission"])
      expect(
        ManagerPeerChallengeRequestSchema.safeParse({ ...admission, [field]: true }).success,
      ).toBe(false);
  });
  it.each(["readFile", "agent.create", "terminal", "owner.manage", "approve", "executeTool"])(
    "denies ordinary RPC widening: %s",
    (operation) => {
      expect(ManagerPeerPayloadSchema.safeParse({ operation }).success).toBe(false);
      expect(ManagerPeerChallengeRequestSchema.safeParse({ ...admission, operation }).success).toBe(
        false,
      );
    },
  );
  it("accepts only canonical 32byte pins and fresh five-second challenges", () => {
    const challenge = {
      ...admission,
      challengeId: "challenge",
      nonce: "A".repeat(43) + "=",
      issuedAt: 100,
      expiresAt: 5100,
    };
    expect(ManagerPeerChallengeSchema.parse(challenge)).toEqual(challenge);
    for (const nonce of ["A".repeat(42) + "B=", "A".repeat(44), "short", "A".repeat(42) + "=="])
      expect(ManagerPeerChallengeSchema.safeParse({ ...challenge, nonce }).success).toBe(false);
    expect(ManagerPeerChallengeSchema.safeParse({ ...challenge, expiresAt: 5101 }).success).toBe(
      false,
    );
    expect(ManagerPeerBindingSchema.safeParse({ ...binding, sourceHostId: "target" }).success).toBe(
      false,
    );
  });
  it("bounds selected IDs and rejects duplicates or generic paths", () => {
    expect(
      ManagerPeerPayloadSchema.parse({ operation: "selectedKnowledge", sourceIds: ["selected"] }),
    ).toEqual({ operation: "selectedKnowledge", sourceIds: ["selected"] });
    for (const sourceIds of [
      [],
      ["same", "same"],
      Array.from({ length: 13 }, (_, index) => `source-${index}`),
    ])
      expect(
        ManagerPeerPayloadSchema.safeParse({ operation: "selectedKnowledge", sourceIds }).success,
      ).toBe(false);
    expect(
      ManagerPeerPayloadSchema.safeParse({
        operation: "outputContent",
        deliverableIds: ["output"],
        path: "../private",
      }).success,
    ).toBe(false);
    expect(
      ManagerPeerPayloadSchema.safeParse({
        operation: "acceptSubgraph",
        stepIds: ["step"],
        proposal: {},
      }).success,
    ).toBe(false);
  });
  it("proofs bind the entire admission and fixed SHA256 MAC encoding", () => {
    expect(
      ManagerPeerProofSchema.parse({ ...admission, challengeId: "challenge", mac: "a".repeat(64) })
        .operation,
    ).toBe("status");
    expect(
      ManagerPeerProofSchema.safeParse({
        ...admission,
        challengeId: "challenge",
        mac: "A".repeat(64),
      }).success,
    ).toBe(false);
    expect(
      ManagerPeerProofSchema.safeParse({
        ...admission,
        challengeId: "challenge",
        mac: "a".repeat(64),
        nonce: "ignored",
      }).success,
    ).toBe(false);
  });
  it("a generic final-text receipt cannot establish review or completion", () => {
    const result = {
      version: 1,
      grantId: "grant",
      generation: 1,
      requestId: "request",
      operation: "status",
      targetTaskId: "task",
      reservationId: "reservation",
      state: "completed",
    };
    expect(ManagerPeerResultSchema.safeParse(result).success).toBe(false);
    expect(
      ManagerPeerResultSchema.safeParse({
        ...result,
        evidence: { kind: "review", finalText: "passed" },
      }).success,
    ).toBe(false);
    expect(ManagerPeerResultSchema.parse({ ...result, state: "uncertain" }).state).toBe(
      "uncertain",
    );
    expect(
      ManagerPeerResultSchema.safeParse({
        ...result,
        state: "uncertain",
        evidence: { kind: "accepted", taskId: "task" },
      }).success,
    ).toBe(false);
  });
});
