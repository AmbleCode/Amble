import type { PeerScope } from "@getpaseo/protocol/peer-coordination";

export type PeerConnectionState = "pending" | "connected";

export interface PeerConnectionRecord {
  peerServerId: string;
  displayName?: string;
  state: PeerConnectionState;
  scope: PeerScope;
  requestedAt: number;
  connectedAt?: number;
}

export interface PeerConnectionSnapshot {
  version: 2;
  connections: PeerConnectionRecord[];
}

export interface PeerConnectionStore {
  /** Record an incoming connection request. Connected peers are returned unchanged. */
  open(input: { peerServerId: string; displayName?: string }): PeerConnectionRecord;
  /** Accept a pending request and grant `coordinate.claim`. Null when none is pending. */
  accept(peerServerId: string): PeerConnectionRecord | null;
  /** Delete a pending request. Connected records are never declined. */
  decline(peerServerId: string): boolean;
  /** Delete any record for the peer. */
  remove(peerServerId: string): boolean;
  /** Connected record for a peer, or null. Pending and missing both fail closed. */
  get(peerServerId: string): PeerConnectionRecord | null;
  list(): PeerConnectionRecord[];
  toSnapshot(): PeerConnectionSnapshot;
}

const PENDING_SCOPE: PeerScope = "presence.read";
const CONNECTED_SCOPE: PeerScope = "coordinate.claim";

function isValidRecord(record: PeerConnectionRecord): boolean {
  return (
    record.peerServerId.trim().length > 0 &&
    (record.state === "pending" || record.state === "connected") &&
    Number.isFinite(record.requestedAt)
  );
}

function cloneRecord(record: PeerConnectionRecord): PeerConnectionRecord {
  return {
    peerServerId: record.peerServerId,
    ...(record.displayName !== undefined ? { displayName: record.displayName } : {}),
    state: record.state,
    scope: record.scope,
    requestedAt: record.requestedAt,
    ...(record.connectedAt !== undefined ? { connectedAt: record.connectedAt } : {}),
  };
}

/**
 * Host-local peer connection records. A missing, pending, or malformed record is
 * the default, and callers must treat it as denied. Only an accepted connection
 * carries `coordinate.claim`; `pending` never authorizes anything.
 *
 * `initial` seeds the store from a persisted snapshot and `onChange` receives the
 * live connection list after every mutation, which is how the daemon persists
 * connections without this module knowing about the disk.
 */
export function createPeerConnectionStore(options?: {
  now?: () => number;
  initial?: readonly PeerConnectionRecord[];
  onChange?: (connections: PeerConnectionRecord[]) => void;
}): PeerConnectionStore {
  const now = options?.now ?? (() => Date.now());
  const onChange = options?.onChange;
  const records = new Map<string, PeerConnectionRecord>();
  for (const record of options?.initial ?? []) {
    if (isValidRecord(record)) records.set(record.peerServerId.trim(), cloneRecord(record));
  }

  const persist = (): void => {
    if (!onChange) return;
    onChange(Array.from(records.values(), cloneRecord));
  };

  return {
    open(input) {
      const peerServerId = input.peerServerId.trim();
      if (peerServerId.length === 0) {
        throw new Error("Invalid peer connection");
      }
      const existing = records.get(peerServerId);
      if (existing?.state === "connected") return cloneRecord(existing);
      const displayName = input.displayName ?? existing?.displayName;
      const record: PeerConnectionRecord = {
        peerServerId,
        ...(displayName !== undefined ? { displayName } : {}),
        state: "pending",
        scope: existing?.scope ?? PENDING_SCOPE,
        requestedAt: existing?.requestedAt ?? now(),
      };
      records.set(peerServerId, record);
      persist();
      return cloneRecord(record);
    },
    accept(peerServerId) {
      const key = peerServerId.trim();
      const existing = records.get(key);
      if (!existing || existing.state !== "pending") return null;
      const record: PeerConnectionRecord = {
        ...cloneRecord(existing),
        state: "connected",
        scope: CONNECTED_SCOPE,
        connectedAt: now(),
      };
      records.set(key, record);
      persist();
      return cloneRecord(record);
    },
    decline(peerServerId) {
      const key = peerServerId.trim();
      const existing = records.get(key);
      if (!existing || existing.state !== "pending") return false;
      records.delete(key);
      persist();
      return true;
    },
    remove(peerServerId) {
      const removed = records.delete(peerServerId.trim());
      if (removed) persist();
      return removed;
    },
    get(peerServerId) {
      const record = records.get(peerServerId.trim());
      if (!record || record.state !== "connected") return null;
      return cloneRecord(record);
    },
    list() {
      return Array.from(records.values(), cloneRecord);
    },
    toSnapshot() {
      return { version: 2, connections: Array.from(records.values(), cloneRecord) };
    },
  };
}
