import { ipcMain, type WebContents } from "electron";
import path from "node:path";
import { PreviewAuthDispatchPermits, type PreviewAuthDispatchPort } from "./dispatch-permits.js";
const CHANNEL = "amble:preview-auth:dispatch-permit";
const permits = new PreviewAuthDispatchPermits();
const guests = new Map<WebContents, number>();
function check(event: Electron.IpcMainEvent, raw: unknown) {
  // Authenticate the actual registered guest/main frame before parsing its ticket.
  event.returnValue =
    guests.has(event.sender) &&
    !event.sender.isDestroyed() &&
    event.senderFrame === event.sender.mainFrame
      ? permits.consume(event.sender, raw)
      : "PREVIEW_AUTH_CHANGED";
}
export const previewAuthDispatchPreloadPath = path.join(__dirname, "dispatch-preload.js");
export function createPreviewAuthDispatchPort(guest: WebContents): PreviewAuthDispatchPort {
  if (guests.size === 0) ipcMain.on(CHANNEL, check);
  guests.set(guest, (guests.get(guest) ?? 0) + 1);
  let closed = false;
  return {
    issue(assertCurrent) {
      if (closed) throw new Error("PREVIEW_AUTH_CHANGED");
      return permits.issue(guest, assertCurrent);
    },
    close() {
      if (closed) return;
      closed = true;
      permits.retire(guest);
      const count = guests.get(guest) ?? 1;
      if (count === 1) guests.delete(guest);
      else guests.set(guest, count - 1);
      if (guests.size === 0) ipcMain.removeListener(CHANNEL, check);
    },
  };
}
