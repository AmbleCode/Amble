import type { PeerRepoKey } from "@getpaseo/protocol/peer-coordination";

export type PeerAuditEventKind =
  | "lookup.received"
  | "connection.requested"
  | "connection.accepted"
  | "connection.declined"
  | "connection.removed"
  | "claim.acquired"
  | "claim.renewed"
  | "claim.released"
  | "claim.denied"
  | "claim.conflict.checked"
  | "denied";

export interface PeerAuditEvent {
  ts: number;
  event: PeerAuditEventKind;
  peerServerId: string;
  repoKey?: PeerRepoKey;
  reason?: string;
}

export function formatPeerAuditLine(event: PeerAuditEvent): string {
  return `${JSON.stringify(event)}\n`;
}

export interface PeerAuditLog {
  record(event: Omit<PeerAuditEvent, "ts">): PeerAuditEvent;
  list(): PeerAuditEvent[];
}

/**
 * Append-only local peer audit trail. Every lookup attempt and connection change
 * is recorded, including denials, so there is no silent path. The audit is local
 * only and never peer-writable. `append` receives one JSONL line per event; the
 * daemon wires it to `peer-audit.jsonl`.
 */
export function createPeerAuditLog(options?: {
  now?: () => number;
  append?: (line: string) => void;
}): PeerAuditLog {
  const now = options?.now ?? (() => Date.now());
  const append = options?.append;
  const events: PeerAuditEvent[] = [];

  return {
    record(event) {
      const full: PeerAuditEvent = { ts: now(), ...event };
      events.push(full);
      append?.(formatPeerAuditLine(full));
      return full;
    },
    list() {
      return events.map((event) => Object.assign({}, event));
    },
  };
}
