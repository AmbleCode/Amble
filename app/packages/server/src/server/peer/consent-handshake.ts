import type { PeerAuditEvent } from "./audit.js";
import type { PeerConnectionRecord } from "./consent-store.js";
import type { PeerRuntime } from "./runtime.js";

export interface PeerAcceptConnectionResult {
  accepted: boolean;
  connection?: PeerConnectionRecord;
}

/**
 * Bilateral connection handshake. These functions hold the state transitions so
 * they can be tested without a Session; the session layer only correlates
 * request/response and enforces `peer.manage`. Every path is audited.
 *
 * There is no invite and no code exchange. Opening records a pending peer on this
 * host; accepting transitions it to connected with `coordinate.claim`, which is
 * the only scope that authorizes observation or claims.
 */

/** Record an incoming connection request. Idempotent for an already-connected peer. */
export function openConnection(
  runtime: PeerRuntime,
  input: { peerServerId: string; displayName?: string },
): PeerConnectionRecord {
  const connection = runtime.connections.open(input);
  runtime.audit.record({
    event: "connection.requested",
    peerServerId: input.peerServerId,
  });
  return connection;
}

/**
 * Accept a pending request and grant `coordinate.claim`. Fails closed
 * (accepted: false) when there is no pending request for that peer.
 */
export function acceptConnection(
  runtime: PeerRuntime,
  input: { peerServerId: string },
): PeerAcceptConnectionResult {
  const connection = runtime.connections.accept(input.peerServerId);
  if (!connection) {
    runtime.audit.record({
      event: "connection.declined",
      peerServerId: input.peerServerId,
      reason: "unknown-request",
    });
    return { accepted: false };
  }
  runtime.audit.record({
    event: "connection.accepted",
    peerServerId: input.peerServerId,
  });
  return { accepted: true, connection };
}

/** Decline a pending request. Returns false (audited) when none was pending. */
export function declineConnection(
  runtime: PeerRuntime,
  input: { peerServerId: string },
): { declined: boolean } {
  const declined = runtime.connections.decline(input.peerServerId);
  runtime.audit.record({
    event: "connection.declined",
    peerServerId: input.peerServerId,
    ...(declined ? {} : { reason: "not-pending" }),
  });
  return { declined };
}

/** Remove any connection record and drop the peer's live claims. Always audited. */
export function removeConnection(
  runtime: PeerRuntime,
  input: { peerServerId: string },
): { removed: boolean } {
  const releasedClaims = runtime.claims.list({ peerServerId: input.peerServerId });
  runtime.claims.releaseAllForPeer(input.peerServerId);
  for (const claim of releasedClaims) {
    runtime.audit.record({
      event: "claim.released",
      peerServerId: input.peerServerId,
      repoKey: claim.repoKey,
      reason: "connection-removed",
    });
  }
  const removed = runtime.connections.remove(input.peerServerId);
  runtime.audit.record({
    event: "connection.removed",
    peerServerId: input.peerServerId,
  });
  return { removed };
}

/**
 * List local connection records. This is a local-owner read: it is audit-free
 * and does not require a connection (there is nothing to authorize for reading
 * your own records).
 */
export function listConnections(
  runtime: PeerRuntime,
  input?: { peerServerId?: string },
): PeerConnectionRecord[] {
  const connections = runtime.connections.list();
  if (input?.peerServerId) {
    return connections.filter((connection) => connection.peerServerId === input.peerServerId);
  }
  return connections;
}

/** Read the local audit trail, optionally filtered by peer and capped. */
export function listAudit(
  runtime: PeerRuntime,
  input: { peerServerId?: string; limit?: number },
): PeerAuditEvent[] {
  let events = runtime.audit.list();
  if (input.peerServerId) {
    events = events.filter((event) => event.peerServerId === input.peerServerId);
  }
  if (input.limit !== undefined) {
    events = events.slice(0, input.limit);
  }
  return events;
}
