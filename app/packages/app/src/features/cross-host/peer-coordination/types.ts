import type { PeerConnectionState } from "@getpaseo/protocol/peer-coordination";

export type { PeerConnectionState };

/** A locally-known peer connection as reported by this host's daemon. */
export interface PeerConnectionRow {
  peerServerId: string;
  displayName?: string;
  state: PeerConnectionState;
  requestedAt: number;
  connectedAt?: number;
}

export interface PeerAuditRow {
  ts: number;
  event: string;
  peerServerId: string;
  reason?: string;
}

export type PeerConnectionErrorCode = "offline" | "failed";

export type PeerConnectionResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: PeerConnectionErrorCode; message?: string };
