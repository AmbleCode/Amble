import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PeerClaimSchema, type PeerClaim } from "@getpaseo/protocol/peer-coordination";

export interface PeerClaimFileSnapshot {
  version: 1;
  claims: PeerClaim[];
}

function parseSnapshot(raw: unknown): PeerClaim[] {
  if (typeof raw !== "object" || raw === null) return [];
  const envelope = raw as { version?: unknown; claims?: unknown };
  if (envelope.version !== 1 || !Array.isArray(envelope.claims)) return [];
  const claims: PeerClaim[] = [];
  for (const entry of envelope.claims) {
    const parsed = PeerClaimSchema.safeParse(entry);
    if (parsed.success) claims.push(parsed.data);
  }
  return claims;
}

/**
 * Read persisted claims and drop any lease whose expiry has already passed.
 * A missing, unreadable, or malformed file yields an empty table rather than an
 * error: stale peer state is never worth failing daemon startup over, and the
 * feature is fail-closed anyway.
 */
export function loadPeerClaims(filePath: string, now: () => number): PeerClaim[] {
  try {
    if (!existsSync(filePath)) return [];
    const raw: unknown = JSON.parse(readFileSync(filePath, "utf8"));
    return parseSnapshot(raw).filter((claim) => claim.expiresAt > now());
  } catch {
    return [];
  }
}

/** Atomic write: serialize to a temp file beside the target, then rename over it. */
export function savePeerClaims(filePath: string, claims: readonly PeerClaim[]): void {
  const snapshot: PeerClaimFileSnapshot = { version: 1, claims: [...claims] };
  const directory = path.dirname(filePath);
  mkdirSync(directory, { recursive: true });
  const tempPath = path.join(
    directory,
    `.${path.basename(filePath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  try {
    writeFileSync(tempPath, JSON.stringify(snapshot, null, 2), "utf8");
    renameSync(tempPath, filePath);
  } catch (error) {
    rmSync(tempPath, { force: true });
    throw error;
  }
}

export function peerClaimsPath(paseoHome: string): string {
  return path.join(paseoHome, "peer-claims.json");
}
