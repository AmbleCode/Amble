import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  ManagerEnrollmentChallengeSchema,
  ManagerEnrollmentProofSchema,
  type ManagerEnrollmentChallenge,
  type ManagerEnrollmentProof,
  type ManagerPeerManagementInput,
} from "@getpaseo/protocol/manager-peer-management";
import {
  ManagerPeerEnrollmentSchema,
  type ManagerPeerEnrollment,
} from "@getpaseo/protocol/manager-peer";
import {
  managerPeerDigest,
  ManagerPeerError,
  type ManagerPeerEnrollmentAuthorization,
} from "../manager-peer/index.js";
import type { ManagerAuthority, StoredManagerTask } from "../manager/index.js";

export interface ManagerEnrollmentPorts {
  hostId: string;
  publicPin: string;
  derivePeerSharedKey(pin: string): Promise<Uint8Array> | Uint8Array;
  readSourceTask(taskId: string): StoredManagerTask | null;
  sourceAuthority(stored: StoredManagerTask): Promise<ManagerAuthority>;
  targetPlacement(
    projectId: string,
    workspaceId: string,
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  validateTarget(
    enrollment: ManagerPeerEnrollment,
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  now?(): number;
}
interface Pending {
  challenge: ManagerEnrollmentChallenge;
  authority: ManagerAuthority;
  assertPlacement(): void;
}
/** Human approval enrollment is a distinct HMAC purpose; it cannot produce peer operation proofs. */
export function createManagerEnrollment(ports: ManagerEnrollmentPorts) {
  const pending = new Map<string, Pending>();
  let closed = false;
  const now = () => (ports.now ?? Date.now)();
  const assertOpen = () => {
    if (closed) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
  };
  const sourceTask = (taskId: string) => {
    assertOpen();
    const stored = ports.readSourceTask(taskId);
    const task = stored?.task;
    if (
      !stored ||
      !task ||
      stored.delegation ||
      !stored.durablePrincipal ||
      !stored.approvedEnvelope ||
      !task.approved ||
      task.approved.proposalDigest !== task.proposal.digest ||
      task.approved.proposalRevision !== task.proposal.revision ||
      managerPeerDigest(stored.approvedEnvelope) !== managerPeerDigest(task.proposal) ||
      ["cancelled", "failed", "complete"].includes(task.state)
    )
      throw new ManagerPeerError("MANAGER_PEER_APPROVAL_REQUIRED");
    return stored;
  };
  async function mac(value: Omit<ManagerEnrollmentProof, "mac">, pin: string): Promise<string> {
    const key = await ports.derivePeerSharedKey(pin);
    if (key.length !== 32 || key.every((byte) => byte === 0))
      throw new ManagerPeerError("MANAGER_PEER_PROOF_INVALID");
    return createHmac("sha256", key)
      .update("lyre.manager-peer.human-enrollment.v1\0")
      .update(managerPeerDigest(value))
      .digest("hex");
  }
  async function issueEnrollmentChallenge(
    input: Extract<ManagerPeerManagementInput, { action: "challenge" }>,
    authority: ManagerAuthority,
  ) {
    assertOpen();
    authority.assertScope({ kind: "host" });
    if (!authority.durablePrincipal || input.sourceHostId === ports.hostId)
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    for (const [id, item] of pending) if (item.challenge.expiresAt <= now()) pending.delete(id);
    if (pending.size >= 256) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const placement = await ports.targetPlacement(
      input.targetProjectId,
      input.targetWorkspaceId,
      authority,
    );
    authority.assertCurrent();
    placement.assertCurrent();
    assertOpen();
    const issuedAt = now();
    const value = ManagerEnrollmentChallengeSchema.parse({
      version: 1,
      id: randomUUID(),
      nonce: randomBytes(32).toString("base64"),
      sourceHostId: input.sourceHostId,
      sourcePin: input.sourcePin,
      sourceTaskId: input.sourceTaskId,
      proposalDigest: input.proposalDigest,
      targetHostId: ports.hostId,
      targetPin: ports.publicPin,
      targetProjectId: input.targetProjectId,
      targetWorkspaceId: input.targetWorkspaceId,
      targetPrincipal: {
        principalId: authority.durablePrincipal.principalId ?? "local-owner",
        generation: authority.durablePrincipal.authorityKey,
      },
      issuedAt,
      expiresAt: issuedAt + 5000,
    });
    pending.set(value.id, {
      challenge: value,
      authority,
      assertPlacement: placement.assertCurrent,
    });
    return structuredClone(value);
  }
  async function prove(value: ManagerEnrollmentChallenge): Promise<ManagerEnrollmentProof> {
    const startedAt = now();
    const challenge = ManagerEnrollmentChallengeSchema.parse(value);
    if (
      challenge.sourceHostId !== ports.hostId ||
      challenge.sourcePin !== ports.publicPin ||
      challenge.targetHostId === ports.hostId ||
      challenge.expiresAt - challenge.issuedAt !== 5000
    )
      throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
    const stored = sourceTask(challenge.sourceTaskId);
    const authority = await ports.sourceAuthority(stored);
    authority.assertCurrent();
    const task = stored.task;
    if (
      task.proposal.digest !== challenge.proposalDigest ||
      !task.proposal.projects.some(
        (project) =>
          project.hostId === challenge.targetHostId &&
          project.projectId === challenge.targetProjectId &&
          project.workspaceId === challenge.targetWorkspaceId,
      )
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    const enrollment = ManagerPeerEnrollmentSchema.parse({
      version: 1,
      sourceHostId: ports.hostId,
      sourcePin: ports.publicPin,
      targetHostId: challenge.targetHostId,
      targetPin: challenge.targetPin,
      targetProjectId: challenge.targetProjectId,
      targetWorkspaceId: challenge.targetWorkspaceId,
      task: {
        id: task.id,
        managerId: task.managerId,
        request: task.request,
        outcome: task.outcome,
        proposal: task.proposal,
        approved: task.approved,
      },
    });
    const body = {
      challenge,
      enrollment,
      sourceIssuer: {
        principalId: stored.durablePrincipal!.principalId ?? "local-owner",
        generation: stored.durablePrincipal!.authorityKey,
      },
    };
    const proof = await mac(body, challenge.targetPin);
    authority.assertCurrent();
    assertOpen();
    if (
      managerPeerDigest(sourceTask(task.id).approvedEnvelope) !==
        managerPeerDigest(stored.approvedEnvelope) ||
      now() < startedAt ||
      now() >= startedAt + 5000
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    return ManagerEnrollmentProofSchema.parse({ ...body, mac: proof });
  }
  async function verify(
    enrollment: ManagerPeerEnrollment,
    value: { proof: ManagerEnrollmentProof; authority: ManagerAuthority },
  ): Promise<ManagerPeerEnrollmentAuthorization> {
    assertOpen();
    value.authority.assertScope({ kind: "host" });
    const proof = ManagerEnrollmentProofSchema.parse(value.proof);
    const original = pending.get(proof.challenge.id);
    pending.delete(proof.challenge.id); // consume before any async proof/reader work
    if (
      !original ||
      managerPeerDigest(original.challenge) !== managerPeerDigest(proof.challenge) ||
      managerPeerDigest(enrollment) !== managerPeerDigest(proof.enrollment) ||
      original.challenge.targetPrincipal.principalId !==
        (value.authority.durablePrincipal?.principalId ?? "local-owner") ||
      enrollment.sourceHostId !== original.challenge.sourceHostId ||
      enrollment.sourcePin !== original.challenge.sourcePin ||
      enrollment.targetHostId !== ports.hostId ||
      enrollment.targetPin !== ports.publicPin ||
      enrollment.task.id !== original.challenge.sourceTaskId ||
      enrollment.task.proposal.digest !== original.challenge.proposalDigest ||
      enrollment.targetProjectId !== original.challenge.targetProjectId ||
      enrollment.targetWorkspaceId !== original.challenge.targetWorkspaceId
    )
      throw new ManagerPeerError("MANAGER_PEER_PROOF_INVALID");
    const assertCurrent = () => {
      assertOpen();
      original.authority.assertCurrent();
      value.authority.assertCurrent();
      original.assertPlacement();
      if (now() >= original.challenge.expiresAt) throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
    };
    assertCurrent();
    const { mac: supplied, ...body } = proof;
    const expected = await mac(body, proof.enrollment.sourcePin);
    assertCurrent();
    if (!timingSafeEqual(Buffer.from(supplied, "hex"), Buffer.from(expected, "hex")))
      throw new ManagerPeerError("MANAGER_PEER_PROOF_INVALID");
    const validated = await ports.validateTarget(enrollment, value.authority);
    assertCurrent();
    validated.assertCurrent();
    return {
      sourceIssuer: proof.sourceIssuer,
      targetPrincipal: original.challenge.targetPrincipal,
      assertCurrent() {
        assertCurrent();
        validated.assertCurrent();
      },
    };
  }
  return {
    challenge: issueEnrollmentChallenge,
    prove,
    verify,
    close() {
      closed = true;
      pending.clear();
    },
  };
}
