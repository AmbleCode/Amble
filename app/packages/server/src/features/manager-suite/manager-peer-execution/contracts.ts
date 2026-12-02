import type { ManagerPeerExecutionRef } from "@getpaseo/protocol/manager-peer-execution-ref";
import type {
  ManagerPeerAuthority,
  ManagerPeerCurrentAuthority,
  ManagerPeerGrant,
} from "../manager-peer/index.js";
import type { ManagerPeerExecutionPacket, ManagerPeerExecutionEvidencePacket } from "./schema.js";

export interface ManagerPeerExecutionEvidenceAuthority {
  assertCurrent(): void;
  recheck(): Promise<void>;
  signal?: AbortSignal;
}

/** Native Source/Target composition owns semantic adaptation, actual generation and every terminal association. */
export interface ManagerPeerExecutionNativePorts {
  /** Calls the actual Host assertManagerAdaptation against the full ORIGINAL approved envelope;
   * reads current plan/projection, canonical task/queue/native terminal owners and all current grants. */
  validateExecution?(
    grant: ManagerPeerGrant,
    packet: ManagerPeerExecutionPacket,
    authority: ManagerPeerAuthority,
  ): Promise<ManagerPeerCurrentAuthority>;
  /** Required after every await and immediately before native admission/persistence/delivery. */
  assertExecutionCurrent?(
    grant: ManagerPeerGrant,
    packet: ManagerPeerExecutionPacket,
    authority: ManagerPeerAuthority,
  ): void;
}

export interface ManagerPeerExecutionEvidencePorts {
  /** Reads actual native stores/byte inspections; never reconstructs a success/failure from wire state. */
  readCurrent?(
    packet: ManagerPeerExecutionEvidencePacket,
    authority: ManagerPeerExecutionEvidenceAuthority,
  ): Promise<ManagerPeerExecutionEvidencePacket | undefined>;
  /** Semantic plan/current authority/terminal ownership must be rechecked after asynchronous reads. */
  validateExecution?(
    packet: ManagerPeerExecutionEvidencePacket,
    authority: ManagerPeerExecutionEvidenceAuthority,
  ): Promise<ManagerPeerCurrentAuthority>;
  assertEvidenceCurrent?(
    packet: ManagerPeerExecutionEvidencePacket,
    authority: ManagerPeerExecutionEvidenceAuthority,
  ): void;
}

/** Returned by the current native owner; absence of a wire ref is accepted only when this is generation zero. */
export interface ManagerPeerCurrentExecution extends ManagerPeerCurrentAuthority {
  execution: ManagerPeerExecutionRef;
  /** Actual last owning target plan, when an association already exists. It is not the source current ref. */
  targetExecution?: ManagerPeerExecutionRef;
}

declare const verified: unique symbol;
export interface ManagerPeerVerifiedExecutionEvidence {
  readonly [verified]: true;
  readonly packet: ManagerPeerExecutionEvidencePacket;
  readonly evidenceDigest: string;
  /** Provider/native identities stay private, including genuine failed producers. */
  readonly producerNativeKeys: readonly string[];
}
