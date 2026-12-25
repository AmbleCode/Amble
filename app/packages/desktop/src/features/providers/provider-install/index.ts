import { app, ipcMain, type IpcMainInvokeEvent } from "electron";
import path from "node:path";
import {
  desktopHostDistribution,
  assertHostOperation,
} from "../../host-presence/mac-app-store/index.js";
import { ProviderInstaller } from "./installer.js";
import { createProviderInstallHandler } from "./handlers.js";
import { connectProviderInstallationHost } from "./host.js";
export type { ProviderInstallSnapshot } from "./types.js";
export function registerProviderInstallIpc(trusted: (event: IpcMainInvokeEvent) => boolean) {
  const installer = new ProviderInstaller({
    destination: path.join(app.getPath("userData"), "provider-tools"),
    connect: connectProviderInstallationHost,
  });
  const observed = new Set<number>();
  const handle = createProviderInstallHandler<IpcMainInvokeEvent>(
    installer,
    trusted,
    (event) => {
      const owner = event.sender.id;
      if (!observed.has(owner)) {
        observed.add(owner);
        event.sender.once("destroyed", () => {
          installer.forget(owner);
          observed.delete(owner);
        });
        event.sender.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
          if (mainFrame && !inPlace) installer.forget(owner);
        });
      }
      return owner;
    },
    () => assertHostOperation(desktopHostDistribution(), "provider-install"),
  );
  ipcMain.handle("amble:provider-install", handle);
  return () => installer.close();
}
