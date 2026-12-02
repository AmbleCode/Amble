import type { ErrorHistoryAuthorizedScope } from "./types";

export interface ErrorHistoryAuthorizationSource {
  projectIds?: Iterable<string | null | undefined> | null;
  sessionIds?: Iterable<string | null | undefined> | null;
}

export interface ViewerAuthorizedConnection {
  connectionId: string;
  projectId?: string | null;
  sessionId?: string | null;
}

function normalizeIds(values?: Iterable<string | null | undefined> | null): string[] {
  if (!values) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const value of values) {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    normalized.push(trimmed);
  }
  return normalized;
}

export function deriveAuthorizedScope(
  source?: ErrorHistoryAuthorizationSource | null,
): ErrorHistoryAuthorizedScope {
  return {
    projectIds: normalizeIds(source?.projectIds),
    sessionIds: normalizeIds(source?.sessionIds),
  };
}

export function authorizedScopeFromConnections(
  connections?: readonly ViewerAuthorizedConnection[] | null,
): ErrorHistoryAuthorizedScope {
  const list = connections ?? [];
  return deriveAuthorizedScope({
    projectIds: list.map((connection) => connection.projectId),
    sessionIds: list.map((connection) => connection.sessionId ?? connection.connectionId),
  });
}
