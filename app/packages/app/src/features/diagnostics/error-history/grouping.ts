import type { DeviceErrorEntry } from "./types";

export interface ErrorIssueGroup {
  key: string;
  /** All authorized, retained occurrences, newest first. */
  entries: DeviceErrorEntry[];
}

export function isUnresolved(entry: DeviceErrorEntry): boolean {
  return entry.resolutionState === "open" || entry.resolutionState === "retrying";
}

/** Scope authorization must run before grouping, including before counts and exports. */
export function groupRepeatedIssues(entries: readonly DeviceErrorEntry[]): ErrorIssueGroup[] {
  const byCause = new Map<string, ErrorIssueGroup>();
  // Reverse first so records captured in the same millisecond keep newest-recorded first.
  const sorted = entries
    .toReversed()
    .sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  for (const entry of sorted) {
    // Sessions, routes, context and resolution describe an occurrence, not a new issue.
    const key = JSON.stringify([
      entry.deviceKind,
      entry.deviceId,
      entry.code,
      entry.projectId,
      entry.workspaceId,
    ]);
    const group = byCause.get(key);
    if (group) group.entries.push(entry);
    else byCause.set(key, { key, entries: [entry] });
  }
  return [...byCause.values()];
}

/** An unresolved occurrence must not be hidden behind a later resolved occurrence. */
export function representativeIssueEntry(entries: DeviceErrorEntry[]): DeviceErrorEntry {
  return entries.find(isUnresolved) ?? entries[0];
}
