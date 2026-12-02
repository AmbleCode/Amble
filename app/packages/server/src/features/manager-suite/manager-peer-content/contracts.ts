import type { ManagerDeliverable } from "@getpaseo/protocol/manager";
import type {
  ManagerPeerBinding,
  ManagerPeerEvidence,
  ManagerPeerPayload,
  ManagerPeerResult,
} from "@getpaseo/protocol/manager-peer";
import type { ManagerPeerAuthority, ManagerPeerGrant } from "../manager-peer/index.js";

export type ManagerPeerOutputBytesPayload = Extract<
  ManagerPeerPayload,
  { operation: "outputBytes" }
>;
export type ManagerPeerByteEvidence = Extract<ManagerPeerEvidence, { kind: "bytes" }>;
export interface ManagerPeerContentAuthority {
  assertCurrent(): void;
  signal?: AbortSignal;
}
export interface ManagerPeerFileSnapshot {
  bytes: Uint8Array;
  revision: string;
}
export interface ManagerPeerContentOptions {
  signal?: AbortSignal;
}
export interface ManagerPeerContentPorts<Authority extends ManagerPeerContentAuthority> {
  /** Actual canonical deliverables of the native task associated with this grant. */
  lookup(grant: ManagerPeerGrant, authority: Authority): Promise<ManagerDeliverable[]>;
  /** The existing file owner receives only the resolved canonical descriptor, never a wire path. */
  readFile(
    deliverable: ManagerDeliverable,
    authority: Authority,
    maxBytes: number,
    options: ManagerPeerContentOptions,
  ): Promise<ManagerPeerFileSnapshot>;
  snapshotFile(
    deliverable: ManagerDeliverable,
    authority: Authority,
    maxBytes: number,
  ): ManagerPeerFileSnapshot;
  /** Exact current native task/association/result descriptor plus current selected scope. */
  assertDeliverableCurrent(
    grant: ManagerPeerGrant,
    deliverable: ManagerDeliverable,
    authority: Authority,
  ): void;
}
export interface ManagerPeerContentRead {
  evidence: ManagerPeerByteEvidence;
  /** Actual owning file is synchronously read and hashed again before delivery. */
  assertCurrent(): void;
}
export interface ManagerPeerOutputReaderPorts {
  /** Root owns authenticated proof admission, persisted request identities and the current receipt fence. */
  request(
    binding: ManagerPeerBinding,
    requestId: string,
    payload: ManagerPeerOutputBytesPayload,
    options: ManagerPeerContentOptions,
  ): Promise<{
    result: ManagerPeerResult;
    assertCurrent(): void;
    /** Native owner component only; never used in place of ordinary Source admission. */
    assertObservationCurrent?(): void;
  }>;
  /** Current source task, exact target association/grant, pinned transport and issuer lease. */
  assertBindingCurrent(binding: ManagerPeerBinding): void;
  /** Registers the actual validated EOF capture privately in the composing owner. */
  captureObservation?(
    snapshot: ManagerPeerOutputSnapshot,
    assertObservationCurrent: () => void,
  ): void;
}
export interface ManagerPeerOutputReadOptions extends ManagerPeerContentOptions {
  requestId: string;
}
export interface ManagerPeerOutputSnapshot extends ManagerPeerFileSnapshot {
  /** Current authenticated remote snapshot receipt; this is not a local filesystem read. */
  assertCurrent(): void;
}
export type ManagerPeerContentRequestAuthority = ManagerPeerAuthority;
