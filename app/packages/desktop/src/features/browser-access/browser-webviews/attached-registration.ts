/**
 * What the app page sends once a tab's webview attaches. Main checks the guest's real session
 * itself; a partition only says which named profile to compare that session with.
 */
export interface AttachedBrowserInput {
  browserId: string;
  serverId: string;
  workspaceId: string;
  webContentsId: number;
  partition?: string;
}

export function readAttachedBrowserInput(input: unknown): AttachedBrowserInput | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return null;
  }
  const record = input as Record<string, unknown>;
  if (typeof record.browserId !== "string" || record.browserId.trim().length === 0) {
    return null;
  }
  if (typeof record.serverId !== "string") {
    return null;
  }
  if (typeof record.workspaceId !== "string") {
    return null;
  }
  if (
    typeof record.webContentsId !== "number" ||
    !Number.isInteger(record.webContentsId) ||
    record.webContentsId <= 0
  ) {
    return null;
  }
  return {
    ...(typeof record.partition === "string" ? { partition: record.partition } : {}),
    browserId: record.browserId.trim(),
    serverId: record.serverId.trim(),
    workspaceId: record.workspaceId.trim(),
    webContentsId: record.webContentsId,
  };
}
