import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PeerScopeSchema } from "@getpaseo/protocol/peer-coordination";
import { z } from "zod";
import type { PeerConnectionRecord } from "./consent-store.js";

export interface PeerConnectionsFileSnapshot {
  version: 2;
  connections: PeerConnectionRecord[];
}

const PeerConnectionRecordSchema = z.strictObject({
  peerServerId: z.string().trim().min(1),
  displayName: z.string().trim().min(1).max(120).optional(),
  state: z.enum(["pending", "connected"]),
  scope: PeerScopeSchema,
  requestedAt: z.number(),
  connectedAt: z.number().optional(),
});

const LegacyConsentRecordSchema = z.strictObject({
  peerServerId: z.string().trim().min(1),
  scope: PeerScopeSchema,
  expiresAt: z.number(),
});

function parseConnections(raw: unknown, now: () => number): PeerConnectionRecord[] {
  if (typeof raw !== "object" || raw === null) return [];
  const envelope = raw as { version?: unknown; connections?: unknown; records?: unknown };

  if (envelope.version === 2) {
    if (!Array.isArray(envelope.connections)) return [];
    const connections: PeerConnectionRecord[] = [];
    for (const entry of envelope.connections) {
      const parsed = PeerConnectionRecordSchema.safeParse(entry);
      if (parsed.success) connections.push(parsed.data);
    }
    return connections;
  }

  // Legacy version 1 envelope: an unexpired consent grant becomes a connected record.
  if (envelope.version === 1) {
    if (!Array.isArray(envelope.records)) return [];
    const current = now();
    const connections: PeerConnectionRecord[] = [];
    for (const entry of envelope.records) {
      const parsed = LegacyConsentRecordSchema.safeParse(entry);
      if (!parsed.success || parsed.data.expiresAt <= current) continue;
      connections.push({
        peerServerId: parsed.data.peerServerId,
        state: "connected",
        scope: parsed.data.scope,
        requestedAt: current,
        connectedAt: current,
      });
    }
    return connections;
  }

  return [];
}

/**
 * Read persisted connection records. A missing, unreadable, or malformed file
 * yields no connections rather than an error: that is the fail-closed direction.
 * Individual malformed entries are skipped, never granted. Legacy version 1
 * consent grants migrate to connected records; expired grants are dropped.
 */
export function loadPeerConnections(filePath: string, now: () => number): PeerConnectionRecord[] {
  try {
    if (!existsSync(filePath)) return [];
    const raw: unknown = JSON.parse(readFileSync(filePath, "utf8"));
    return parseConnections(raw, now);
  } catch {
    return [];
  }
}

/** Atomic write: serialize to a temp file beside the target, then rename over it. */
export function savePeerConnections(
  filePath: string,
  connections: readonly PeerConnectionRecord[],
): void {
  const snapshot: PeerConnectionsFileSnapshot = { version: 2, connections: [...connections] };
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

export function peerConnectionsPath(paseoHome: string): string {
  return path.join(paseoHome, "peer-consent.json");
}
