import { contextBridge, ipcRenderer } from "electron";
// Sandboxed and tsc-compiled: import only Electron, never local runtime modules.
contextBridge.exposeInMainWorld(
  "__amblePreviewAuthDispatch",
  Object.freeze({
    consume(ticket: unknown) {
      if (typeof ticket !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(ticket))
        return "PREVIEW_AUTH_CHANGED";
      return ipcRenderer.sendSync("amble:preview-auth:dispatch-permit", ticket);
    },
  }),
);
