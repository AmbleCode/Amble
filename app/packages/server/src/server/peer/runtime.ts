import { createPeerAuditLog, type PeerAuditLog } from "./audit.js";
import { createPeerClaimTable, type PeerClaimTable } from "./claims.js";
import { loadPeerClaims, peerClaimsPath, savePeerClaims } from "./claims-persistence.js";
import {
  loadPeerConnections,
  peerConnectionsPath,
  savePeerConnections,
} from "./consent-persistence.js";
import { createPeerConnectionStore, type PeerConnectionStore } from "./consent-store.js";
import { createPeerRateLimiter, type PeerRateLimiter } from "./rate-limit.js";

export interface PeerRuntime {
  connections: PeerConnectionStore;
  claims: PeerClaimTable;
  rateLimit: PeerRateLimiter;
  audit: PeerAuditLog;
}

export interface PeerRuntimeOptions {
  now?: () => number;
  appendAudit?: (line: string) => void;
  connections?: PeerConnectionStore;
  claims?: PeerClaimTable;
  rateLimit?: PeerRateLimiter;
  claimsPath?: string;
  connectionsPath?: string;
  paseoHome?: string;
}

function resolveConnections(
  options: PeerRuntimeOptions | undefined,
  now: () => number,
  connectionsPath: string | undefined,
): PeerConnectionStore {
  if (options?.connections) return options.connections;
  if (!connectionsPath) return createPeerConnectionStore({ now });
  return createPeerConnectionStore({
    now,
    initial: loadPeerConnections(connectionsPath, now),
    onChange: (connections) => savePeerConnections(connectionsPath, connections),
  });
}

function resolveClaims(
  options: PeerRuntimeOptions | undefined,
  now: () => number,
  claimsPath: string | undefined,
): PeerClaimTable {
  if (options?.claims) return options.claims;
  if (!claimsPath) return createPeerClaimTable({ now });
  return createPeerClaimTable({
    now,
    initial: loadPeerClaims(claimsPath, now),
    onChange: (claims) => savePeerClaims(claimsPath, claims),
  });
}

function createAuditLog(
  now: (() => number) | undefined,
  appendAudit: ((line: string) => void) | undefined,
): PeerAuditLog {
  return createPeerAuditLog({
    ...(now ? { now } : {}),
    ...(appendAudit ? { append: appendAudit } : {}),
  });
}

/**
 * Daemon-scoped peer coordination state. `now` and `appendAudit` are injectable
 * for tests; the daemon passes a writer for `peer-audit.jsonl`.
 *
 * When `connectionsPath` (or `paseoHome`, from which it is derived) is given,
 * connections are loaded from that file at construction and written back
 * atomically after every open/accept/decline/remove. `claimsPath` works the same
 * way for claims.
 */
export function createPeerRuntime(options?: PeerRuntimeOptions): PeerRuntime {
  const now = options?.now;
  const nowFn = now ?? (() => Date.now());
  const claimsPath =
    options?.claimsPath ?? (options?.paseoHome ? peerClaimsPath(options.paseoHome) : undefined);
  const connectionsPath =
    options?.connectionsPath ??
    (options?.paseoHome ? peerConnectionsPath(options.paseoHome) : undefined);
  return {
    connections: resolveConnections(options, nowFn, connectionsPath),
    claims: resolveClaims(options, nowFn, claimsPath),
    rateLimit: options?.rateLimit ?? createPeerRateLimiter(now ? { now } : undefined),
    audit: createAuditLog(now, options?.appendAudit),
  };
}
