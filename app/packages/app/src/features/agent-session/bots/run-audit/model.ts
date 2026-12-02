import type { SongRunAuditEntry as BotsRunAuditEntry } from "@getpaseo/protocol/song-run-audit";

export type RunAuditKind = BotsRunAuditEntry["initiator"]["kind"];

const INITIATOR_LABELS: Record<RunAuditKind, string> = {
  person: "You",
  schedule: "Schedule",
  responsibility: "Responsibility wake",
  handoff: "Another bot (handoff)",
  memory: "Memory",
  agent: "Agent tool",
  webhook: "Webhook",
};

/** Plain-language initiator; a kind from a newer host is shown as received, never guessed. */
export function initiatorLabel(kind: string): string {
  return (INITIATOR_LABELS as Record<string, string>)[kind] ?? kind;
}

export type RunAuditReadError = "denied" | "unavailable";

export function classifyAuditError(error: unknown): RunAuditReadError {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("SONG_RUN_AUDIT_DENIED") ? "denied" : "unavailable";
}

export function emptyStateKey(unattendedOnly: boolean): "none" | "filtered" {
  return unattendedOnly ? "filtered" : "none";
}

/** Rows from a later page can repeat a seq after a retry; keep the first copy. */
export function appendEntries(
  current: readonly BotsRunAuditEntry[],
  page: readonly BotsRunAuditEntry[],
): BotsRunAuditEntry[] {
  const seen = new Set(current.map((entry) => entry.seq));
  return [...current, ...page.filter((entry) => !seen.has(entry.seq))];
}

/**
 * The short reference to one run-audit run. The Connections panel shows the same eight characters
 * on a standing answer as the audit list shows on the row, so the two can be matched by eye.
 */
export function runAuditReference(runId: string): string {
  return runId.replace(/[^A-Za-z0-9]/g, "").slice(0, 8);
}
