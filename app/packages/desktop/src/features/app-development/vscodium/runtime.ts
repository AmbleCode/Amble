import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { BrowserWindow, session } from "electron";
import type { IdeRuntime } from "./types.js";
import { startIdeEngine, type IdeEngine } from "./engine.js";
import { configureIdeWindow } from "./window.js";

export { ideEnvironment } from "./engine.js";
export { isIdeNavigation } from "./window.js";

export function createIdeRuntime(dataRoot: string): IdeRuntime {
  let engine: IdeEngine | null = null;
  let window: BrowserWindow | null = null;
  let starting: AbortController | null = null;
  let stopping: Promise<void> | null = null;
  const stop = (): Promise<void> => {
    if (stopping) return stopping;
    starting?.abort();
    const current = engine;
    engine = null;
    const view = window;
    window = null;
    if (view && !view.isDestroyed()) view.destroy();
    stopping = (current ? current.stop() : Promise.resolve())
      .catch((error: unknown) => {
        engine = current;
        throw error;
      })
      .finally(() => {
        stopping = null;
      });
    return stopping;
  };
  return {
    stop,
    async open(engineNode, folder, onExit) {
      await stop();
      const cancellation = new AbortController();
      starting = cancellation;
      const retire = async (error?: Error) => {
        let failure = error;
        try {
          await stop();
        } catch {
          failure = new Error("TOOL_RUNTIME_SETUP");
        }
        onExit(failure);
      };
      try {
        let started: IdeEngine | null = null;
        started = await startIdeEngine({
          engineNode,
          dataRoot,
          signal: cancellation.signal,
          onExit: (error) => {
            if (engine !== started) return;
            void retire(error);
          },
        });
        engine = started;
        cancellation.signal.throwIfAborted();
        const isolated = session.fromPartition(`amble-ide-${randomBytes(16).toString("hex")}`);
        isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
        isolated.setPermissionCheckHandler(() => false);
        await isolated.cookies.set({
          url: started.origin,
          name: "vscode-tkn",
          value: started.token,
          httpOnly: true,
          sameSite: "strict",
        });
        const view = new BrowserWindow({
          title: "VSCodium IDE — Amble",
          width: 1200,
          height: 850,
          show: false,
          webPreferences: {
            session: isolated,
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webviewTag: false,
          },
        });
        window = view;
        configureIdeWindow(view, started.origin);
        view.on("closed", () => {
          if (window === view) {
            void retire();
          }
        });
        const url = new URL(started.origin);
        url.searchParams.set("folder", decodeURIComponent(pathToFileURL(folder).pathname));
        let loadTimer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            view.loadURL(url.toString()),
            new Promise<never>((_resolve, reject) => {
              loadTimer = setTimeout(() => reject(new Error("TOOL_RUNTIME_SETUP")), 30000);
            }),
          ]);
        } finally {
          if (loadTimer) clearTimeout(loadTimer);
        }
        cancellation.signal.throwIfAborted();
        view.show();
      } catch {
        await stop().catch(() => {});
        throw new Error("TOOL_RUNTIME_SETUP");
      } finally {
        if (starting === cancellation) starting = null;
      }
    },
  };
}
