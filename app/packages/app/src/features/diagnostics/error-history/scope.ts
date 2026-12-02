import type { DeviceErrorEntry, ErrorHistoryAuthorizedScope } from "./types";

export function scopeAllowsEntry(
  entry: DeviceErrorEntry,
  scope: ErrorHistoryAuthorizedScope,
): boolean {
  if (entry.projectId && scope.projectIds.includes(entry.projectId)) return true;
  if (entry.sessionId && scope.sessionIds.includes(entry.sessionId)) return true;
  return false;
}

export function filterAuthorizedEntries(
  entries: DeviceErrorEntry[],
  scope: ErrorHistoryAuthorizedScope | null | undefined,
): DeviceErrorEntry[] {
  if (!scope) return entries;
  return entries.filter((entry) => scopeAllowsEntry(entry, scope));
}

export function isEmptyScope(scope: ErrorHistoryAuthorizedScope): boolean {
  return scope.projectIds.length === 0 && scope.sessionIds.length === 0;
}
