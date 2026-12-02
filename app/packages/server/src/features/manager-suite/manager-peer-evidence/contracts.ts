import type { ManagerPeerBinding } from "@getpaseo/protocol/manager-peer";
import type { ManagerPeerTaskAssociation } from "@getpaseo/protocol/manager-peer-evidence";
import type { ManagerPeerEvidencePacket } from "./schema.js";

export interface ManagerPeerEvidenceAuthority {
  assertCurrent(): void;
  recheck(): Promise<void>;
  signal?: AbortSignal;
}

export interface ManagerPeerEvidencePorts {
  /** Native readers must resolve the actual durable association, source/target task, current placements,
   * committed queue witnesses, byte/decoder inspection and current source/output snapshots. */
  readCurrent?(
    binding: ManagerPeerBinding,
    association: ManagerPeerTaskAssociation,
    authority: ManagerPeerEvidenceAuthority,
  ): Promise<ManagerPeerEvidencePacket | undefined>;
  /** Required final synchronous transport/grant/association/task/native/timeline/file/source snapshot fence. */
  assertEvidenceCurrent?(
    packet: ManagerPeerEvidencePacket,
    authority: ManagerPeerEvidenceAuthority,
  ): void;
}

declare const verified: unique symbol;
export interface ManagerPeerVerifiedEvidence {
  readonly [verified]: true;
  readonly packet: ManagerPeerEvidencePacket;
  readonly evidenceDigest: string;
  /** Private across-host identity keys, never exported into a model/tool/public snapshot. */
  readonly producerNativeKeys: readonly string[];
}
