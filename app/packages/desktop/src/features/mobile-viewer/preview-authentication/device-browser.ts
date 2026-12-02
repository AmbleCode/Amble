import { shell } from "electron";
import { PreviewAuthBrowserDepartures } from "./browser-launch.js";
export const previewAuthDeviceBrowser = new PreviewAuthBrowserDepartures((url) =>
  shell.openExternal(url),
);
export const receivePreviewAuthDeviceReturn = (url: string) =>
  previewAuthDeviceBrowser.receive(url);
