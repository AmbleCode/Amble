import { createHmac, timingSafeEqual } from "node:crypto";
import {
  MANAGER_PEER_ADMISSION_BYTES,
  ManagerPeerChallengeSchema,
  ManagerPeerProofSchema,
  type ManagerPeerChallenge,
} from "@getpaseo/protocol/manager-peer";
import type { ManagerPeerCurrentAuthority, ManagerPeerProofPort } from "./contracts.js";
import { assertManagerPeerBytes, managerPeerDigest } from "./digest.js";
import { ManagerPeerError } from "./errors.js";

/** Bootstrap owns the existing Curve25519 keypair and deriveSharedKey; this port never reads it. */
export function createManagerPeerProofPort(input: {
  hostId: string;
  publicPin: string;
  derivePeerSharedKey(peerPin: string): Uint8Array | Promise<Uint8Array>;
  /** Required on the source before producing any task proof. */
  assertSourceTaskCurrent?(
    binding: ManagerPeerChallenge["binding"],
  ): ManagerPeerCurrentAuthority | Promise<ManagerPeerCurrentAuthority>;
  /** Execution-aware operations and both review operations require an actual native preparation/current-plan reservation. */
  assertSourceOperationCurrent?(
    challenge: ManagerPeerChallenge,
  ): ManagerPeerCurrentAuthority | Promise<ManagerPeerCurrentAuthority>;
}): ManagerPeerProofPort {
  function peerPin(challenge: ManagerPeerChallenge, producing: boolean): string {
    const { binding } = challenge;
    const host = producing ? binding.sourceHostId : binding.targetHostId;
    const pin = producing ? binding.sourcePin : binding.targetPin;
    if (host !== input.hostId || pin !== input.publicPin)
      throw new ManagerPeerError("MANAGER_PEER_PROOF_INVALID");
    return producing ? binding.targetPin : binding.sourcePin;
  }
  async function mac(challenge: ManagerPeerChallenge, producing: boolean): Promise<string> {
    assertManagerPeerBytes(challenge, MANAGER_PEER_ADMISSION_BYTES);
    const parsed = ManagerPeerChallengeSchema.parse(challenge);
    const pin = peerPin(parsed, producing);
    let authority: ManagerPeerCurrentAuthority | undefined;
    let operationAuthority: ManagerPeerCurrentAuthority | undefined;
    if (producing) {
      if (!input.assertSourceTaskCurrent) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      authority = await input.assertSourceTaskCurrent(parsed.binding);
      authority.assertCurrent();
      if (
        parsed.execution ||
        parsed.operation === "acceptReview" ||
        parsed.operation === "resumeReview" ||
        parsed.operation === "associateExecution" ||
        parsed.operation === "applyExecutionPlan" ||
        parsed.operation === "retireDelegation"
      ) {
        if (!input.assertSourceOperationCurrent)
          throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        operationAuthority = await input.assertSourceOperationCurrent(parsed);
        operationAuthority.assertCurrent();
      }
    }
    const shared = await input.derivePeerSharedKey(pin);
    if (shared.length !== 32 || shared.every((byte) => byte === 0))
      throw new ManagerPeerError("MANAGER_PEER_PROOF_INVALID");
    authority?.assertCurrent();
    operationAuthority?.assertCurrent();
    return createHmac("sha256", shared)
      .update("lyre.manager-peer.task-proof.v1\0")
      .update(managerPeerDigest(parsed))
      .digest("hex");
  }
  return {
    async prove(challenge) {
      const { challengeId, version, binding, operation, requestId, payloadDigest, execution } =
        challenge;
      return ManagerPeerProofSchema.parse({
        challengeId,
        version,
        binding,
        operation,
        requestId,
        payloadDigest,
        ...(execution ? { execution } : {}),
        mac: await mac(challenge, true),
      });
    },
    async verify(challenge, proof) {
      assertManagerPeerBytes(proof, MANAGER_PEER_ADMISSION_BYTES);
      const parsed = ManagerPeerProofSchema.parse(proof);
      const { nonce: _nonce, issuedAt: _issuedAt, expiresAt: _expiresAt, ...expected } = challenge;
      const { mac: supplied, ...actual } = parsed;
      if (managerPeerDigest(expected) !== managerPeerDigest(actual)) return false;
      return timingSafeEqual(
        Buffer.from(await mac(challenge, false), "hex"),
        Buffer.from(supplied, "hex"),
      );
    },
  };
}
