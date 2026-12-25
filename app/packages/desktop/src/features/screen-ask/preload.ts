// The ask window's only bridge. Sandboxed preload: it may load "electron" and nothing else.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("screenAsk", {
  ready: () => ipcRenderer.invoke("amble:screen-ask:ready"),
  act: (action: unknown) => ipcRenderer.invoke("amble:screen-ask:act", action),
  onState(listener: (state: unknown) => void) {
    ipcRenderer.on("amble:screen-ask:state", (_event, state: unknown) => listener(state));
  },
});
