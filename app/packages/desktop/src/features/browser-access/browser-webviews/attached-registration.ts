/**
 * What the app page sends once a tab's webview attaches. It names no partition: main checks the
 * guest's real session itself, so a partition string from the page would prove nothing.
 */
export interface AttachedBrowserInput {
  browserId: string;
  serverId: string;
  workspaceId: string;
  webContentsId: number;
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
    browserId: record.browserId.trim(),
    serverId: record.serverId.trim(),
    workspaceId: record.workspaceId.trim(),
    webContentsId: record.webContentsId,
  };
}
