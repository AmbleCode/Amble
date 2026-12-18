// The ask window's only bridge. Sandboxed preload: it may load "electron" and nothing else.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("screenAsk", {
  ready: () => ipcRenderer.invoke("lyre:screen-ask:ready"),
  act: (action: unknown) => ipcRenderer.invoke("lyre:screen-ask:act", action),
  onState(listener: (state: unknown) => void) {
    ipcRenderer.on("lyre:screen-ask:state", (_event, state: unknown) => listener(state));
  },
});
