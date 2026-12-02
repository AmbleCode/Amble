import { MANAGER_PEER_PRIVATE_EVIDENCE_BYTES } from "@getpaseo/protocol/manager-peer-evidence";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import { ManagerPeerError } from "../manager-peer/index.js";
import { ManagerPeerEvidencePacketSchema, type ManagerPeerEvidencePacket } from "./schema.js";
import type {
  ManagerPeerEvidenceAuthority,
  ManagerPeerEvidencePorts,
  ManagerPeerVerifiedEvidence,
} from "./contracts.js";
import {
  assertManagerPeerPacket,
  managerPeerEvidencePacketDigest,
  managerPeerTaskWorkDigest,
} from "./validation.js";

function parsePacket(value: unknown): ManagerPeerEvidencePacket {
  try {
    if (Buffer.byteLength(JSON.stringify(value), "utf8") > MANAGER_PEER_PRIVATE_EVIDENCE_BYTES)
      throw new Error();
    return ManagerPeerEvidencePacketSchema.parse(value);
  } catch {
    throw new ManagerPeerError("MANAGER_PEER_INVALID_REQUEST");
  }
}

function validate(packet: ManagerPeerEvidencePacket): string[] {
  try {
    return assertManagerPeerPacket(packet);
  } catch (error) {
    if (error instanceof ManagerPeerError) throw error;
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  }
}

/** Qualification only. The actual authority/read/snapshot owners remain injected host composition. */
export function createManagerPeerEvidenceVerifier(ports: ManagerPeerEvidencePorts) {
  function current(authority: ManagerPeerEvidenceAuthority): void {
    if (authority.signal?.aborted) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    authority.assertCurrent();
  }
  async function verify(
    value: unknown,
    authority: ManagerPeerEvidenceAuthority,
  ): Promise<ManagerPeerVerifiedEvidence> {
    if (!ports.readCurrent || !ports.assertEvidenceCurrent)
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    current(authority);
    const packet = parsePacket(value);
    const producerNativeKeys = validate(packet);
    await authority.recheck();
    current(authority);
    const actualValue = await ports.readCurrent(packet.binding, packet.association, authority);
    current(authority);
    if (!actualValue) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const actual = parsePacket(actualValue);
    validate(actual);
    const evidenceDigest = managerPeerEvidencePacketDigest(packet);
    if (managerPeerEvidencePacketDigest(actual) !== evidenceDigest)
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    await authority.recheck();
    current(authority);
    ports.assertEvidenceCurrent(actual, authority);
    current(authority);
    return Object.freeze({
      packet: structuredClone(actual),
      producerNativeKeys: Object.freeze(producerNativeKeys),
      evidenceDigest,
    }) as ManagerPeerVerifiedEvidence;
  }
  return {
    verify,
    async verifySourceReview(
      value: unknown,
      sourceTask: ManagerTask,
      authority: ManagerPeerEvidenceAuthority,
    ) {
      const qualified = await verify(value, authority);
      const packet = qualified.packet;
      if (
        packet.kind !== "review" ||
        packet.reviewScope !== "source-global" ||
        !["in_review", "ready", "complete"].includes(sourceTask.state) ||
        managerPeerTaskWorkDigest(packet.reviewedTask) !== managerPeerTaskWorkDigest(sourceTask)
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      ports.assertEvidenceCurrent!(packet, authority);
      current(authority);
      return qualified;
    },
  };
}
