import { existsSync } from "node:fs";
import { join } from "node:path";
import type {
  BrowserWindow,
  BrowserWindowConstructorOptions,
  IpcMain,
  IpcMainInvokeEvent,
  Session,
  WebContents,
} from "electron";
import { BrowserProfilesManager } from "./manager.js";
import { createBrowserProfilesStore, readBrowserCookieFile } from "./storage.js";
import { createBrowserProfileSessionAdapter } from "./session-adapter.js";
import { removeOrphanBrowserProfilePartitions } from "./orphan-cleanup.js";
import { installBrowserProfilesIpc } from "./integration.js";

export async function createDesktopBrowserProfilesRuntime(input: {
  userDataPath: string;
  ipcMain: Pick<IpcMain, "handle" | "removeHandler">;
  fromPartition(partition: string): Session;
  listWebContents(): WebContents[];
  createWindow(options: BrowserWindowConstructorOptions): BrowserWindow;
  initializePartition(session: Session): void;
  routedPartitions?(profileId: string): Promise<string[]>;
  releaseRouted?(profileId: string): void;
  requireCaller(event: IpcMainInvokeEvent): { id: number };
  chooseCookieFile(event: IpcMainInvokeEvent): Promise<string | null>;
}) {
  const sessions = new Map<string, Session>();
  const inspectors = new Set<BrowserWindow>();
  const openingInspectors = new Set<BrowserWindow>();
  let disposed = false;
  let disposal: Promise<void> | null = null;
  const assertLive = () => {
    if (disposed) throw new Error("BROWSER_PROFILE_UNAVAILABLE");
  };
  const manager = await BrowserProfilesManager.open({
    store: createBrowserProfilesStore(join(input.userDataPath, "browser-identities.json")),
    removeOrphanPartitions: async (catalogIds) => {
      await removeOrphanBrowserProfilePartitions(
        join(input.userDataPath, "Partitions"),
        catalogIds,
      );
    },
    routedPartitions: input.routedPartitions,
    releaseRouted: input.releaseRouted,
    partitionDirectoryExists: (name) => existsSync(join(input.userDataPath, "Partitions", name)),
    initializePartition: async (partition) => {
      const session = input.fromPartition(partition);
      input.initializePartition(session);
      sessions.set(partition, session);
    },
    fromPartition: (partition) => {
      const session = input.fromPartition(partition);
      return createBrowserProfileSessionAdapter(session, async () => {
        assertLive();
        const window = input.createWindow({
          show: false,
          webPreferences: {
            session,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            webviewTag: false,
          },
        });
        inspectors.add(window);
        openingInspectors.add(window);
        const dispose = () => {
          openingInspectors.delete(window);
          inspectors.delete(window);
          if (!window.isDestroyed()) window.destroy();
        };
        try {
          window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
          await window.loadURL("about:blank");
          assertLive();
          window.webContents.debugger.attach("1.3");
          openingInspectors.delete(window);
          return {
            sendCommand: (method: string, params?: Record<string, unknown>) =>
              window.webContents.debugger.sendCommand(method, params),
            dispose,
          };
        } catch (error) {
          dispose();
          throw error;
        }
      });
    },
    activeGuests: (partition) =>
      input
        .listWebContents()
        .filter(
          (contents) =>
            !contents.isDestroyed() &&
            contents.session === (sessions.get(partition) ?? input.fromPartition(partition)) &&
            ["window", "webview"].includes(contents.getType()) &&
            ![...inspectors].some(
              (window) => !window.isDestroyed() && window.webContents === contents,
            ),
        ).length,
  });
  const disposeIpc = installBrowserProfilesIpc({
    ipcMain: input.ipcMain,
    manager,
    requireCaller: input.requireCaller,
    chooseCookieFile: input.chooseCookieFile,
    readCookieFile: readBrowserCookieFile,
  });
  return {
    manager,
    profileForSession(session: Session) {
      if (disposed) return null;
      const entry = [...sessions].find(([, candidate]) => candidate === session);
      return entry ? manager.profileForPartition(entry[0]) : null;
    },
    dispose(): Promise<void> {
      if (disposal) return disposal;
      disposed = true;
      disposeIpc();
      manager.dispose();
      // Cancel windows still loading. A leased inspector remains alive until its
      // current transaction can restore cookies; manager admission prevents the
      // transaction from importing further data after disposal.
      for (const window of openingInspectors) if (!window.isDestroyed()) window.destroy();
      disposal = manager.whenIdle().then(() => {
        for (const window of inspectors) if (!window.isDestroyed()) window.destroy();
        openingInspectors.clear();
        inspectors.clear();
        sessions.clear();
        return undefined;
      });
      return disposal;
    },
  };
}
