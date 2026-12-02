import type {
  SongConnectionSnapshot,
  SongConnectionStandingEntry,
} from "@getpaseo/protocol/song-connections";
import { runAuditReference } from "../run-audit/model";

/**
 * Pure presentation model for the Owner's standing approvals list (ADR-0173). The host decides what
 * is listed and enforces Turn off; this only groups, orders and words what the host sent.
 */
export type StandingEntry = SongConnectionStandingEntry;

export type StandingList =
  | { support: "none" }
  | { support: "unavailable" }
  | { support: "listed"; entries: StandingEntry[] };

/** `none` when the host sends no `standing` (an older host, or no standing store): the list is not drawn. */
export function standingList(snapshot: SongConnectionSnapshot | null): StandingList {
  const standing = snapshot?.standing;
  if (!standing) return { support: "none" };
  if (standing.unavailable) return { support: "unavailable" };
  return { support: "listed", entries: standing.entries };
}

export const standingToolKey = (serverName: string, toolName: string) =>
  `${serverName}\n${toolName}`;

/** The entries that belong to one tool (shown beside it), in the host's order. */
export function standingForTool(
  entries: readonly StandingEntry[],
  serverName: string,
  toolName: string,
): StandingEntry[] {
  return entries.filter((entry) => entry.serverName === serverName && entry.toolName === toolName);
}

/** The entries whose tool is not on screen (another server selected, or the tool is gone from the catalog). */
export function standingElsewhere(
  entries: readonly StandingEntry[],
  shown: { serverName: string; toolNames: readonly string[] } | null,
): StandingEntry[] {
  if (!shown) return [...entries];
  const names = new Set(shown.toolNames);
  return entries.filter(
    (entry) => entry.serverName !== shown.serverName || !names.has(entry.toolName),
  );
}

export const standingReference = (entry: StandingEntry): string | null =>
  entry.runId ? runAuditReference(entry.runId) || null : null;

/**
 * "Last used" is the time of the last run that went through the answer, which includes the run the
 * Owner allowed when they gave it. Null for an answer saved before the host kept this time.
 */
export const standingLastUsed = (entry: StandingEntry): number | null => entry.lastUsedAt ?? null;

export type StandingFailure = "denied" | "failed";
export const standingFailure = (code: string | null): StandingFailure =>
  code === "SONG_CONNECTIONS_DENIED" ? "denied" : "failed";
