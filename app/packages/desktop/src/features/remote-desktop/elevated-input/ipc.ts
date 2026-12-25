import { ipcMain } from "electron";
import { elevatedInputAvailable } from "./availability.js";

export const ELEVATED_INPUT_AVAILABLE_COMMAND = "amble:elevated-input:available";

export interface RegisterElevatedInputIpcOptions {
  isTrustedRequest(event: Electron.IpcMainInvokeEvent): boolean;
  /** Test seam; production probes the service pipe. */
  available?: () => Promise<boolean>;
}

/**
 * Tells Settings whether the elevated input service is present on this
 * computer. It reports presence only; frames never cross this channel.
 */
export function registerElevatedInputIpc(options: RegisterElevatedInputIpcOptions): () => void {
  const available = options.available ?? elevatedInputAvailable;
  ipcMain.handle(ELEVATED_INPUT_AVAILABLE_COMMAND, async (event) => {
    if (!options.isTrustedRequest(event)) throw new Error("ELEVATED_INPUT_UNTRUSTED_SENDER");
    return { available: await available().catch(() => false) };
  });
  return () => ipcMain.removeHandler(ELEVATED_INPUT_AVAILABLE_COMMAND);
}
