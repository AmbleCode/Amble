import path from "node:path";
import { crashReporter } from "electron";
import type {
  App,
  AutoUpdater,
  BrowserWindow,
  CrashReporter,
  Dialog,
  IpcMain,
  IpcMainEvent,
  IpcMainInvokeEvent,
  WebContents,
} from "electron";
import {
  createCrashLog,
  createRendererSampleStore,
  installRendererRecovery,
  observeChildProcessFailures,
  observeMainProcessExceptions,
  reloadApplicationWindow,
  startLocalCrashDumps,
} from "./index.js";

export interface DesktopRecoveryRuntimeOptions {
  app: App;
  autoUpdater: AutoUpdater;
  crashReporter?: CrashReporter;
  dialog: Pick<Dialog, "showMessageBox">;
  ipcMain: Pick<IpcMain, "on" | "removeListener">;
  allContents: () => WebContents[];
  logDirectory: () => string;
  appVersion: string;
  isStoreBuild: boolean;
  expectedAppUrl: string;
  isTrustedAppRequest: (event: IpcMainInvokeEvent | IpcMainEvent) => boolean;
  connectionTraceEnabled: boolean;
  log: {
    warn: (message: string, ...args: unknown[]) => void;
    error: (message: string, ...args: unknown[]) => void;
  };
}

export interface DesktopRecoveryRuntime {
  isQuitting: () => boolean;
  cancelQuitting: () => void;
  attachWindow: (
    win: BrowserWindow,
    initialUrl: string,
  ) => { dispose: () => void; initialLoadFailed: (error?: unknown) => void };
  attachTraceConsole: (contents: WebContents) => void;
}

export function createDesktopRecoveryRuntime(
  options: DesktopRecoveryRuntimeOptions,
): DesktopRecoveryRuntime {
  const recordCrash = createCrashLog({
    directory: options.logDirectory,
    appVersion: options.appVersion,
  });
  const rendererSamples = createRendererSampleStore();
  let recoveryQuitting = false;
  // Observe intent only; the existing quit/update owners retain every decision.
  options.app.on("before-quit", () => {
    recoveryQuitting = true;
  });
  options.autoUpdater.on("before-quit-for-update", () => {
    recoveryQuitting = true;
  });
  const stopObservingChildFailures = observeChildProcessFailures(options.app, recordCrash);
  const stopObservingMainExceptions = observeMainProcessExceptions(process, recordCrash);
  options.app.once("will-quit", () => {
    stopObservingChildFailures();
    stopObservingMainExceptions();
  });
  startLocalCrashDumps({
    app: options.app,
    reporter: options.crashReporter ?? crashReporter,
    isStoreBuild: options.isStoreBuild,
    record: recordCrash,
  });

  if (options.connectionTraceEnabled) {
    options.ipcMain.on("amble:diag-close", (event, message: unknown) => {
      if (!options.isTrustedAppRequest(event)) {
        options.log.warn("[desktop] PREVIEW_IPC_DENIED: diagnostic sender rejected");
        return;
      }
      try {
        options.log.error(`[renderer-console] ${String(message).slice(0, 20000)}`);
      } catch {
        // ignore
      }
    });
  }

  return {
    isQuitting: () => recoveryQuitting,
    cancelQuitting: () => {
      recoveryQuitting = false;
    },
    attachWindow(win, initialUrl) {
      const windowId = win.id;
      const webContentsId = win.webContents.id;
      const recovery = installRendererRecovery({
        window: win,
        expectedAppUrl: options.expectedAppUrl,
        dialog: options.dialog,
        record: (entry) => {
          // Explain a freeze or crash: the renderer's last health samples go in first.
          if (entry.event === "unresponsive" || entry.event === "render-process-gone") {
            const samples = rendererSamples.read(win.id);
            if (samples.length)
              recordCrash({ event: "renderer-samples", windowId: win.id, samples });
          }
          return recordCrash(entry);
        },
        isQuitting: () => recoveryQuitting,
        reload: reloadApplicationWindow({
          contents: win.webContents,
          allContents: options.allContents,
          initialLoad: () => win.loadURL(initialUrl),
        }),
      });
      const onRendererSample = (event: IpcMainEvent, raw: unknown) => {
        if (event.sender.id === webContentsId && options.isTrustedAppRequest(event))
          rendererSamples.accept(windowId, raw);
      };
      options.ipcMain.on("amble:renderer-diagnostics:sample", onRendererSample);
      win.once("closed", () => {
        options.ipcMain.removeListener("amble:renderer-diagnostics:sample", onRendererSample);
        rendererSamples.forget(windowId);
      });
      return recovery;
    },
    attachTraceConsole(contents) {
      if (!options.connectionTraceEnabled) return;
      contents.on("console-message", (_event, _level, message, line, sourceId) => {
        try {
          if (typeof message === "string" && message.includes("[DIAG-CLOSE]")) {
            options.log.error(`[renderer-console] ${message} (line=${line} src=${sourceId})`);
          }
        } catch {
          // ignore
        }
      });
    },
  };
}

export function resolveDesktopLogDirectory(getFile: () => { path: string }): string {
  return path.dirname(getFile().path);
}
