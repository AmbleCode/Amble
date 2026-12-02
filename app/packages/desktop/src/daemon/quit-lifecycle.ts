// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { DesktopSettingsStore } from "../settings/desktop-settings.js";
import type { ManagerBackgroundDisposition } from "../features/manager-suite/manager-background-lifecycle/index.js";

export type DesktopQuitDisposition =
  | ManagerBackgroundDisposition
  | { kind: "not_owned" | "preference_retained" };

interface QuitLifecycleSettings {
  daemon: {
    keepRunningAfterQuit: boolean;
  };
}

interface BeforeQuitEvent {
  preventDefault(): void;
}

interface BeforeQuitApp {
  exit(code: number): void;
}

interface ExternalQuitSignalSource {
  on(signal: NodeJS.Signals, listener: () => void): unknown;
}

interface QuitLifecycle {
  handleBeforeQuit(event: BeforeQuitEvent): void;
  handleBeforeQuitForUpdate(): void;
}

interface DeferredUpdateQuit {
  promise: Promise<boolean>;
  resolve(): void;
}

export interface StopOnQuitDeps {
  requireOwnedShutdown?: boolean;
  settingsStore: Pick<DesktopSettingsStore, "get">;
  isDesktopManagedDaemonRunning: () => boolean;
  stopDaemon: (onShutdownRequested: () => void) => Promise<DesktopQuitDisposition>;
  showShutdownFeedback: () => void;
}

export function registerExternalQuitSignals({
  signals,
  quit,
}: {
  signals: ExternalQuitSignalSource;
  quit: () => void;
}): void {
  let quitRequested = false;
  for (const signal of ["SIGHUP", "SIGINT", "SIGTERM"] satisfies NodeJS.Signals[]) {
    signals.on(signal, () => {
      if (quitRequested) return;
      quitRequested = true;
      quit();
    });
  }
}

export function shouldStopDesktopManagedDaemonOnQuit(settings: QuitLifecycleSettings): boolean {
  return !settings.daemon.keepRunningAfterQuit;
}

export async function stopDesktopManagedDaemonOnQuitIfNeeded(
  deps: StopOnQuitDeps,
): Promise<DesktopQuitDisposition> {
  if (
    !deps.requireOwnedShutdown &&
    !shouldStopDesktopManagedDaemonOnQuit(await deps.settingsStore.get())
  ) {
    return { kind: "preference_retained" };
  }

  if (!deps.requireOwnedShutdown && !deps.isDesktopManagedDaemonRunning()) {
    return { kind: "not_owned" };
  }

  return deps.stopDaemon(deps.showShutdownFeedback);
}

function waitForUpdateDeadline(signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    signal.addEventListener("abort", () => resolve(false), { once: true });
  });
}

function createDeferredUpdateQuit(): DeferredUpdateQuit {
  let resolvePromise!: (started: boolean) => void;
  const promise = new Promise<boolean>((resolve) => {
    resolvePromise = resolve;
  });
  return { promise, resolve: () => resolvePromise(true) };
}

export function createQuitLifecycle({
  requireConfirmedShutdown = false,
  app,
  closeTransportSessions,
  stopDesktopManagedDaemonIfNeeded,
  installAppUpdateOnQuit,
  createUpdateDeadlineSignal,
  onStopError,
  onUpdateError,
}: {
  requireConfirmedShutdown?: boolean;
  app: BeforeQuitApp;
  closeTransportSessions: () => void;
  stopDesktopManagedDaemonIfNeeded: () => Promise<DesktopQuitDisposition>;
  installAppUpdateOnQuit: (signal: AbortSignal) => Promise<boolean>;
  createUpdateDeadlineSignal: () => AbortSignal;
  onStopError: (error: unknown) => void;
  onUpdateError: (error: unknown) => void;
}): QuitLifecycle {
  // The first quit waits for daemon shutdown and update revalidation. A validated
  // update re-fires app.quit(); otherwise app.exit(0) bypasses Electron's macOS
  // window-all-closed handler, which would veto that second quit.
  let quitting = false;
  let quittingForUpdate = false;
  const updateQuit = createDeferredUpdateQuit();

  function handleBeforeQuit(event: BeforeQuitEvent): void {
    if (!requireConfirmedShutdown) closeTransportSessions();
    if (quittingForUpdate) return;
    if (quitting) {
      if (requireConfirmedShutdown) {
        event.preventDefault();
        return;
      }
      // MacUpdater's no-relaunch path calls app.quit() without emitting
      // before-quit-for-update. A second quit is equivalent handoff evidence.
      updateQuit.resolve();
      return;
    }
    quitting = true;
    event.preventDefault();

    void (async () => {
      let disposition: DesktopQuitDisposition;
      let stopError: unknown;
      try {
        disposition = await stopDesktopManagedDaemonIfNeeded();
      } catch (error) {
        if (requireConfirmedShutdown) stopError = error;
        else onStopError(error);
        disposition = { kind: "uncertain", code: "MANAGER_UNAVAILABLE" };
      }
      if (disposition.kind === "manager_retained" || disposition.kind === "uncertain") {
        if (requireConfirmedShutdown) {
          quitting = false;
          onStopError(new Error("MAC_APP_STORE_QUIT_STOP_UNCONFIRMED", { cause: stopError }));
          return;
        }
        app.exit(0);
        return;
      }
      if (requireConfirmedShutdown) closeTransportSessions();

      const signal = createUpdateDeadlineSignal();
      const updateInstallation = installAppUpdateOnQuit(signal).catch((error) => {
        onUpdateError(error);
        return false;
      });
      const installingUpdate = await Promise.race([
        updateInstallation,
        waitForUpdateDeadline(signal),
      ]);
      if (installingUpdate) {
        const handoffStarted = await Promise.race([
          updateQuit.promise,
          waitForUpdateDeadline(createUpdateDeadlineSignal()),
        ]);
        if (handoffStarted) {
          return;
        }
      }

      app.exit(0);
    })();
  }

  return {
    handleBeforeQuit,
    handleBeforeQuitForUpdate() {
      quittingForUpdate = true;
      updateQuit.resolve();
    },
  };
}
