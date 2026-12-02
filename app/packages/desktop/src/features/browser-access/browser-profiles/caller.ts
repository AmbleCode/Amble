import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
import { requireTrustedAppIpc } from "../../../window/trusted-app.js";
import { profileError } from "./contracts.js";

/** Device-local settings authority, shared with the existing browser-data owner.
 * A remote host's grants never authorize this IPC. Remote pages, preview guests,
 * child frames and unowned popup windows cannot become a local app-window owner.
 */
export function createBrowserProfilesCallerGate(input: {
  expectedAppUrl: string;
  isOwnedWindow(webContentsId: number): boolean;
}) {
  return (
    event: Pick<IpcMainInvokeEvent | IpcMainEvent, "sender" | "senderFrame">,
  ): { id: number } => {
    requireTrustedAppIpc(event, input.expectedAppUrl);
    if (event.sender.isDestroyed() || !input.isOwnedWindow(event.sender.id)) {
      return profileError(
        "BROWSER_PROFILE_CALLER_DENIED",
        "Browser profile access is unavailable from this window.",
      );
    }
    return { id: event.sender.id };
  };
}
