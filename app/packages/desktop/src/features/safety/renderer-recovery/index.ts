import type { App, BrowserWindow, Dialog, Event, RenderProcessGoneDetails } from "electron";
import { hasAppOrigin } from "../../../window/trusted-app.js";
import type { CrashWriter } from "./crash-log.js";

export { createCrashLog } from "./crash-log.js";
export { createRendererSampleStore } from "./renderer-samples.js";
export { startLocalCrashDumps } from "./local-dumps.js";
export { reloadApplicationWindow } from "./reload-window.js";
export {
  createDesktopRecoveryRuntime,
  resolveDesktopLogDirectory,
  type DesktopRecoveryRuntime,
  type DesktopRecoveryRuntimeOptions,
} from "./desktop-runtime.js";

export const UNRESPONSIVE_DELAY_MS = 10_000;
const RELOAD_DEADLINE_MS = 30_000;
const AUTO_RELOAD_COOLDOWN_MS = 60_000;
const AUTO_RELOAD_WINDOW_MS = 5 * 60_000;
const MAX_AUTO_RELOADS = 2;

// Only composed for Amble application windows, never guests, previews or Studio.
export function installRendererRecovery(options: {
  window: BrowserWindow;
  expectedAppUrl: string;
  dialog: Pick<Dialog, "showMessageBox">;
  record: CrashWriter;
  isQuitting: () => boolean;
  reload: (unresponsive: boolean) => void | Promise<unknown>;
  now?: () => number;
  unresponsiveDelayMs?: number;
}): { dispose: () => void; initialLoadFailed: (error?: unknown) => void } {
  const win = options.window;
  const contents = win.webContents;
  const now = options.now ?? Date.now;
  let disposed = false;
  let closing = false;
  let unresponsive = false;
  let generation = 0;
  let dialogPending = false;
  let queuedPrompt: "freeze" | "crash" | "load" | undefined;
  let dialogAbort: AbortController | undefined;
  let freezeTimer: ReturnType<typeof setTimeout> | undefined;
  let reloadTimer: ReturnType<typeof setTimeout> | undefined;
  let manualReloadPending = false;
  const autoReloads: number[] = [];
  const record = (
    event: string,
    details: { reason?: string; exitCode?: number; errorCode?: number } = {},
  ) => {
    try {
      options.record({ event, windowId: win.id, ...details });
    } catch {
      /* Logging cannot block recovery. */
    }
  };
  const active = () =>
    !disposed && !closing && !options.isQuitting() && !win.isDestroyed() && !contents.isDestroyed();
  const trusted = () =>
    active() &&
    contents.getType() === "window" &&
    (!contents.getURL() || hasAppOrigin(contents.getURL(), options.expectedAppUrl));
  const clearFreezeTimer = () => {
    clearTimeout(freezeTimer);
    freezeTimer = undefined;
  };
  const clearReloadTimer = () => {
    clearTimeout(reloadTimer);
    reloadTimer = undefined;
  };
  const invalidateDialog = () => {
    generation++;
    dialogAbort?.abort();
  };

  const reload = (automatic: boolean) => {
    if (!trusted()) return;
    invalidateDialog();
    clearFreezeTimer();
    clearReloadTimer();
    const wasUnresponsive = unresponsive;
    unresponsive = false;
    queuedPrompt = undefined;
    manualReloadPending = !automatic;
    record(automatic ? "reload-auto" : "reload-manual");
    const attempt = generation;
    reloadTimer = setTimeout(() => {
      reloadTimer = undefined;
      manualReloadPending = false;
      if (trusted()) {
        record("reload-timeout");
        void prompt("load");
      }
    }, RELOAD_DEADLINE_MS);
    try {
      void Promise.resolve(options.reload(wasUnresponsive)).catch(() => {
        if (!active() || attempt !== generation || !reloadTimer) return;
        clearReloadTimer();
        manualReloadPending = false;
        record("reload-failed");
        void prompt("load");
      });
    } catch {
      clearReloadTimer();
      manualReloadPending = false;
      record("reload-failed");
      void prompt("load");
    }
  };

  const scheduleFreezePrompt = () => {
    if (dialogPending || freezeTimer || !unresponsive || !trusted()) return;
    freezeTimer = setTimeout(() => {
      freezeTimer = undefined;
      if (unresponsive && trusted()) void prompt("freeze");
    }, options.unresponsiveDelayMs ?? UNRESPONSIVE_DELAY_MS);
  };

  async function prompt(kind: "freeze" | "crash" | "load"): Promise<void> {
    if (!trusted()) return;
    if (dialogPending) {
      queuedPrompt = kind;
      invalidateDialog();
      return;
    }
    dialogPending = true;
    const attempt = generation;
    dialogAbort = new AbortController();
    try {
      const { response } = await options.dialog.showMessageBox(win, {
        type: "warning",
        title: "Amble",
        message:
          kind === "freeze"
            ? "Amble is not responding"
            : kind === "crash"
              ? "Amble's window stopped unexpectedly"
              : "Amble's window could not load",
        detail:
          "Wait to keep this window open, or reload the window. Running agents continue. Reload uses saved drafts; recent unsaved edits and form values may be lost.",
        buttons: ["Wait", "Reload window"],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        signal: dialogAbort.signal,
      });
      if (!trusted() || attempt !== generation || (kind === "freeze" && !unresponsive)) return;
      if (response === 1) reload(false);
      else {
        record("wait");
        if (kind === "freeze") scheduleFreezePrompt();
      }
    } catch {
      if (attempt === generation && active()) record("dialog-failed");
    } finally {
      dialogPending = false;
      dialogAbort = undefined;
      const next = queuedPrompt;
      queuedPrompt = undefined;
      if (next && (next !== "freeze" || unresponsive)) void prompt(next);
      if (unresponsive) scheduleFreezePrompt();
    }
  }

  const onUnresponsive = () => {
    if (!trusted()) return;
    record("unresponsive");
    unresponsive = true;
    scheduleFreezePrompt();
  };
  const onResponsive = () => {
    record("responsive");
    unresponsive = false;
    queuedPrompt = undefined;
    clearFreezeTimer();
    invalidateDialog();
  };
  const onGone = (_event: Event, details: RenderProcessGoneDetails) => {
    record("render-process-gone", { reason: details.reason, exitCode: details.exitCode });
    if (!trusted() || details.reason === "clean-exit") return;
    // A user-authorized restart of a hung renderer also emits this event. Its
    // pending reload/deadline owns completion; do not reload a second time.
    if (manualReloadPending) return;
    clearReloadTimer();
    manualReloadPending = false;
    clearFreezeTimer();
    unresponsive = false;
    const timestamp = now();
    while (autoReloads.length && timestamp - autoReloads[0]! >= AUTO_RELOAD_WINDOW_MS)
      autoReloads.shift();
    const last = autoReloads.at(-1);
    if (
      autoReloads.length < MAX_AUTO_RELOADS &&
      (last === undefined || timestamp - last >= AUTO_RELOAD_COOLDOWN_MS)
    ) {
      autoReloads.push(timestamp);
      reload(true);
    } else void prompt("crash");
  };
  const onLoadFailure = (
    _event: Event,
    errorCode: number,
    _description: string,
    validatedURL: string,
    isMainFrame: boolean,
  ) => {
    if (!isMainFrame || errorCode === -3 || !hasAppOrigin(validatedURL, options.expectedAppUrl))
      return;
    record("did-fail-load", { errorCode });
    clearReloadTimer();
    manualReloadPending = false;
    if (trusted()) void prompt("load");
  };
  const onLoaded = () => {
    clearReloadTimer();
    manualReloadPending = false;
    queuedPrompt = undefined;
    invalidateDialog();
    if (trusted()) record("window-loaded"); // Document loaded, not proof of healthy React UI.
  };
  const onClose = (event: Event) => {
    closing = true;
    manualReloadPending = false;
    invalidateDialog();
    clearFreezeTimer();
    clearReloadTimer();
    record("close");
    // Respect an existing owner's cancellation without changing its close policy.
    queueMicrotask(() => {
      if (event.defaultPrevented && !disposed) closing = false;
    });
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    manualReloadPending = false;
    queuedPrompt = undefined;
    invalidateDialog();
    clearFreezeTimer();
    clearReloadTimer();
    win.off("unresponsive", onUnresponsive);
    win.off("responsive", onResponsive);
    win.off("close", onClose);
    win.off("closed", dispose);
    contents.off("render-process-gone", onGone);
    contents.off("did-fail-load", onLoadFailure);
    contents.off("did-finish-load", onLoaded);
    contents.off("destroyed", dispose);
  };
  win.on("unresponsive", onUnresponsive);
  win.on("responsive", onResponsive);
  win.on("close", onClose);
  win.once("closed", dispose);
  contents.on("render-process-gone", onGone);
  contents.on("did-fail-load", onLoadFailure);
  contents.on("did-finish-load", onLoaded);
  contents.once("destroyed", dispose);
  return {
    dispose,
    initialLoadFailed: (error) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ERR_ABORTED")
        return;
      if (!active()) return;
      if (!win.isVisible()) win.show();
      record("reload-failed");
      // did-fail-load normally opened this already; do not queue a duplicate.
      if (!dialogPending) void prompt("load");
    },
  };
}

export function observeChildProcessFailures(
  app: Pick<App, "on" | "off">,
  record: CrashWriter,
): () => void {
  const onGone = (_event: Event, details: { reason: string; exitCode: number; type: string }) => {
    try {
      record({
        event: "child-process-gone",
        reason: details.reason,
        exitCode: details.exitCode,
        processType: details.type,
      });
    } catch {
      /* Observation only. */
    }
  };
  app.on("child-process-gone", onGone);
  return () => {
    app.off("child-process-gone", onGone);
  };
}

// `uncaughtExceptionMonitor` runs before Electron's own handler and cannot replace it,
// so this records fatal main-process evidence without installing a continue-after-error
// policy. Node also raises promoted unhandled rejections through this event, which is why
// origin distinguishes the two. No message, stack, path or URL enters crash.log.
export function observeMainProcessExceptions(
  process: Pick<NodeJS.Process, "on" | "off">,
  record: CrashWriter,
): () => void {
  const onUncaught = (_error: Error, origin: string) => {
    try {
      record({ event: "main-uncaught-exception", origin });
    } catch {
      /* Observation only. */
    }
  };
  process.on("uncaughtExceptionMonitor", onUncaught);
  return () => {
    process.off("uncaughtExceptionMonitor", onUncaught);
  };
}
