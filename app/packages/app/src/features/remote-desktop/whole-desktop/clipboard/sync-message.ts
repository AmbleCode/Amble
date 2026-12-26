import type { ClipboardSyncStatus } from "./auto-sync";

type Translate = (key: string) => string;

/** The one line shown while sync is on, paused, or stopped; empty when it is simply off. */
export function clipboardSyncMessage(t: Translate, status: ClipboardSyncStatus): string {
  const key = "desktopClipboardSync.";
  if (status.state === "off") return "";
  if (status.state === "paused") return t(`${key}paused`);
  if (status.state === "stopped") {
    if (status.note === "permission") return t(`${key}stoppedPermission`);
    if (status.note === "view-only") return t(`${key}stoppedViewOnly`);
    return t(`${key}stopped`);
  }
  if (status.note === "hidden") return t(`${key}hidden`);
  if (status.note === "slow") return t(`${key}slow`);
  return t(status.send ? `${key}active` : `${key}activeReceive`);
}
