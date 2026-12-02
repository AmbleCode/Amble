export interface RemoteAppTarget {
  serverId: string;
  sourceId: string;
  title: string;
  grant: "view" | "control";
}

/**
 * Reads a `remoteApp` studio-tab state value. Anything malformed fails closed:
 * an unreadable target must never open a session against a guessed source.
 */
export function readRemoteAppTarget(value: unknown): RemoteAppTarget | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const serverId = typeof record.serverId === "string" ? record.serverId.trim() : "";
  const sourceId = typeof record.sourceId === "string" ? record.sourceId.trim() : "";
  if (!serverId || !sourceId) return null;
  return {
    serverId,
    sourceId,
    title: typeof record.title === "string" && record.title.trim() ? record.title : sourceId,
    grant: record.grant === "control" ? "control" : "view",
  };
}
