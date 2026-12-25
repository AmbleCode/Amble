// Runs in the isolated frame's web view, in the host page only (not in the document's frame: the
// web view has no node integration in subframes). Sandboxed preloads cannot require local modules,
// so the channel names are repeated from index.ts, which a test keeps in step.
import { contextBridge, ipcRenderer } from "electron";

const MESSAGE_CHANNEL = "amble:isolated-frame:message";
const LOADED_CHANNEL = "amble:isolated-frame:loaded";
/** Larger than the app accepts (4 MiB of JSON); the app checks again. */
const MAX_TEXT = 8 * 1024 * 1024;

let deliver: ((text: string) => void) | null = null;
ipcRenderer.on(MESSAGE_CHANNEL, (_event, text: unknown) => {
  if (typeof text === "string" && text.length <= MAX_TEXT) deliver?.(text);
});

contextBridge.exposeInMainWorld(
  "ambleFrameRelay",
  Object.freeze({
    toHost(text: unknown) {
      if (typeof text === "string" && text.length <= MAX_TEXT) {
        ipcRenderer.sendToHost(MESSAGE_CHANNEL, text);
      }
    },
    loaded() {
      ipcRenderer.sendToHost(LOADED_CHANNEL);
    },
    onHostMessage(callback: unknown) {
      if (typeof callback === "function") deliver = callback as (text: string) => void;
    },
  }),
);
