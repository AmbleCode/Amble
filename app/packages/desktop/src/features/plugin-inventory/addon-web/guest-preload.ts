// Runs in an add-on's web view (main frame). Sandboxed preloads cannot require local modules, so the
// channel name is repeated from electron.ts, which a test keeps in step. The page's own script uses
// `window.ambleAddonRelay` to talk to the panel that hosts it.
import { contextBridge, ipcRenderer } from "electron";

const CHANNEL = "amble:addon-web:message";
const MAX_TEXT = 8 * 1024 * 1024;

let deliver: ((text: string) => void) | null = null;
ipcRenderer.on(CHANNEL, (_event, text: unknown) => {
  if (typeof text === "string" && text.length <= MAX_TEXT) deliver?.(text);
});

contextBridge.exposeInMainWorld(
  "ambleAddonRelay",
  Object.freeze({
    toHost(text: unknown) {
      if (typeof text === "string" && text.length <= MAX_TEXT)
        ipcRenderer.sendToHost(CHANNEL, text);
    },
    onHostMessage(callback: unknown) {
      if (typeof callback === "function") deliver = callback as (text: string) => void;
    },
  }),
);
