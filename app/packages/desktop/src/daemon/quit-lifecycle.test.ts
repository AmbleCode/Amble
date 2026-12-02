// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_DESKTOP_SETTINGS } from "../settings/desktop-settings";
import {
  createQuitLifecycle,
  registerExternalQuitSignals,
  shouldStopDesktopManagedDaemonOnQuit,
  stopDesktopManagedDaemonOnQuitIfNeeded,
  type DesktopQuitDisposition,
} from "./quit-lifecycle";

const SETTINGS_STOP_ON_QUIT = DEFAULT_DESKTOP_SETTINGS;
const SETTINGS_KEEP_RUNNING = {
  ...DEFAULT_DESKTOP_SETTINGS,
  daemon: {
    ...DEFAULT_DESKTOP_SETTINGS.daemon,
    keepRunningAfterQuit: true,
  },
};

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function waitForQuitLifecycle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe("quit-lifecycle", () => {
  it.each(["uncertain", "throw"] as const)(
    "Store quit stays open after %s shutdown and can retry",
    async (mode) => {
      let confirmed = false;
      const exit = vi.fn(),
        close = vi.fn(),
        error = vi.fn(),
        install = vi.fn(async () => false);
      const stop = vi.fn(async (): Promise<DesktopQuitDisposition> => {
        if (confirmed) return { kind: "stopped" };
        if (mode === "throw") throw new Error("DAEMON_STOP_NOT_CONFIRMED");
        return { kind: "uncertain", code: "MANAGER_UNAVAILABLE" };
      });
      const lifecycle = createQuitLifecycle({
        requireConfirmedShutdown: true,
        app: { exit },
        closeTransportSessions: close,
        stopDesktopManagedDaemonIfNeeded: stop,
        installAppUpdateOnQuit: install,
        createUpdateDeadlineSignal: () => new AbortController().signal,
        onStopError: error,
        onUpdateError: vi.fn(),
      });
      lifecycle.handleBeforeQuit({ preventDefault: vi.fn() });
      await waitForQuitLifecycle();
      expect(exit).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      expect(install).not.toHaveBeenCalled();
      expect(error).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: "MAC_APP_STORE_QUIT_STOP_UNCONFIRMED" }),
      );
      expect(error).toHaveBeenCalledOnce();
      confirmed = true;
      lifecycle.handleBeforeQuit({ preventDefault: vi.fn() });
      await waitForQuitLifecycle();
      expect(exit).toHaveBeenCalledOnce();
      expect(close).toHaveBeenCalledOnce();
      expect(stop).toHaveBeenCalledTimes(2);
    },
  );

  it("mandatory Store shutdown consults the owned stop authority even when a synchronous status read is unavailable", async () => {
    const stop = vi.fn(
      async (): Promise<DesktopQuitDisposition> => ({
        kind: "uncertain",
        code: "MANAGER_UNAVAILABLE",
      }),
    );
    await expect(
      stopDesktopManagedDaemonOnQuitIfNeeded({
        requireOwnedShutdown: true,
        settingsStore: {
          get: async () => {
            throw new Error("unreadable");
          },
        },
        isDesktopManagedDaemonRunning: () => false,
        stopDaemon: stop,
        showShutdownFeedback: vi.fn(),
      }),
    ).resolves.toMatchObject({ kind: "uncertain" });
    expect(stop).toHaveBeenCalledOnce();
  });
  it.each(["manager_retained", "uncertain"] as const)(
    "%s exits the client without automatic update installation",
    async (kind) => {
      const install = vi.fn(async () => false);
      const exit = vi.fn();
      const disposition: DesktopQuitDisposition =
        kind === "manager_retained"
          ? { kind, reason: "approved_manager_work" }
          : { kind, code: "MANAGER_UNAVAILABLE" };
      const lifecycle = createQuitLifecycle({
        app: { exit },
        closeTransportSessions: vi.fn(),
        stopDesktopManagedDaemonIfNeeded: async () => disposition,
        installAppUpdateOnQuit: install,
        createUpdateDeadlineSignal: () => new AbortController().signal,
        onStopError: vi.fn(),
        onUpdateError: vi.fn(),
      });
      lifecycle.handleBeforeQuit({ preventDefault: vi.fn() });
      await waitForQuitLifecycle();
      expect(exit).toHaveBeenCalledExactlyOnceWith(0);
      expect(install).not.toHaveBeenCalled();
    },
  );
  it("stop admission failure remains uncertain and suppresses automatic update", async () => {
    const install = vi.fn(async () => false);
    const error = vi.fn();
    const exit = vi.fn();
    const lifecycle = createQuitLifecycle({
      app: { exit },
      closeTransportSessions: vi.fn(),
      stopDesktopManagedDaemonIfNeeded: async () => {
        throw new Error("MANAGER_UNAVAILABLE");
      },
      installAppUpdateOnQuit: install,
      createUpdateDeadlineSignal: () => new AbortController().signal,
      onStopError: error,
      onUpdateError: vi.fn(),
    });
    lifecycle.handleBeforeQuit({ preventDefault: vi.fn() });
    await waitForQuitLifecycle();
    expect(error).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
    expect(install).not.toHaveBeenCalled();
  });
  it("turns external termination signals into one Electron quit", () => {
    const listeners = new Map<NodeJS.Signals, () => void>();
    const quits: string[] = [];

    registerExternalQuitSignals({
      signals: {
        on: (signal, listener) => {
          listeners.set(signal, listener);
        },
      },
      quit: () => quits.push("quit"),
    });

    expect(Array.from(listeners.keys())).toEqual(["SIGHUP", "SIGINT", "SIGTERM"]);
    listeners.get("SIGTERM")?.();
    listeners.get("SIGHUP")?.();
    expect(quits).toEqual(["quit"]);
  });

  it("stops by default and only keeps running when keepRunningAfterQuit is enabled", () => {
    expect(shouldStopDesktopManagedDaemonOnQuit(SETTINGS_STOP_ON_QUIT)).toBe(true);
    expect(shouldStopDesktopManagedDaemonOnQuit(SETTINGS_KEEP_RUNNING)).toBe(false);
  });

  it("short-circuits without inspecting the daemon when keep-running is on", async () => {
    const events: string[] = [];

    const stopped = await stopDesktopManagedDaemonOnQuitIfNeeded({
      settingsStore: { get: async () => SETTINGS_KEEP_RUNNING },
      isDesktopManagedDaemonRunning: () => {
        events.push("inspect");
        return true;
      },
      stopDaemon: async () => {
        events.push("stop");
        return { kind: "stopped" };
      },
      showShutdownFeedback: () => {
        events.push("feedback");
      },
    });

    expect(stopped).toEqual({ kind: "preference_retained" });
    expect(events).toEqual([]);
  });

  it("Store edition requests owned shutdown without changing a saved keep-running preference", async () => {
    let stopped = false;
    const result = await stopDesktopManagedDaemonOnQuitIfNeeded({
      requireOwnedShutdown: true,
      settingsStore: {
        get: async () => {
          throw new Error("unreadable preferences");
        },
      },
      isDesktopManagedDaemonRunning: () => true,
      stopDaemon: async () => {
        stopped = true;
        return { kind: "stopped" };
      },
      showShutdownFeedback: () => {},
    });
    expect(stopped).toBe(true);
    expect(result).toEqual({ kind: "stopped" });
    expect(SETTINGS_KEEP_RUNNING.daemon.keepRunningAfterQuit).toBe(true);
  });

  it("does not stop a manually started daemon on quit", async () => {
    const events: string[] = [];

    const stopped = await stopDesktopManagedDaemonOnQuitIfNeeded({
      settingsStore: { get: async () => SETTINGS_STOP_ON_QUIT },
      isDesktopManagedDaemonRunning: () => false,
      stopDaemon: async () => {
        events.push("stop");
        return { kind: "stopped" };
      },
      showShutdownFeedback: () => {
        events.push("feedback");
      },
    });

    expect(stopped).toEqual({ kind: "not_owned" });
    expect(events).toEqual([]);
  });

  it("shows feedback then stops a desktop-managed daemon", async () => {
    const events: string[] = [];

    const stopped = await stopDesktopManagedDaemonOnQuitIfNeeded({
      settingsStore: { get: async () => SETTINGS_STOP_ON_QUIT },
      isDesktopManagedDaemonRunning: () => true,
      stopDaemon: async (onShutdownRequested) => {
        onShutdownRequested();
        events.push("stop");
        return { kind: "stopped" };
      },
      showShutdownFeedback: () => {
        events.push("feedback");
      },
    });

    expect(stopped).toEqual({ kind: "stopped" });
    expect(events).toEqual(["feedback", "stop"]);
  });

  it("revalidates updates after daemon shutdown before exiting", async () => {
    const stopDecision = deferred<DesktopQuitDisposition>();
    const updateDecision = deferred<boolean>();
    const events: string[] = [];

    const quitLifecycle = createQuitLifecycle({
      app: {
        exit: (code) => {
          events.push(`exit:${code}`);
        },
      },
      closeTransportSessions: () => {
        events.push("close-transports");
      },
      stopDesktopManagedDaemonIfNeeded: () => stopDecision.promise,
      installAppUpdateOnQuit: () => updateDecision.promise,
      createUpdateDeadlineSignal: () => new AbortController().signal,
      onStopError: () => {
        events.push("stop-error");
      },
      onUpdateError: () => {
        events.push("update-error");
      },
    });

    quitLifecycle.handleBeforeQuit({
      preventDefault: () => {
        events.push("prevent-default");
      },
    });

    expect(events).toEqual(["close-transports", "prevent-default"]);

    events.push("daemon-stopped");
    stopDecision.resolve({ kind: "not_owned" });
    await waitForQuitLifecycle();

    expect(events).toEqual(["close-transports", "prevent-default", "daemon-stopped"]);

    events.push("update-checked");
    updateDecision.resolve(false);
    await waitForQuitLifecycle();

    expect(events).toEqual([
      "close-transports",
      "prevent-default",
      "daemon-stopped",
      "update-checked",
      "exit:0",
    ]);

    quitLifecycle.handleBeforeQuit({
      preventDefault: () => {
        events.push("second-prevent-default");
      },
    });

    expect(events.at(-1)).toBe("close-transports");
    expect(events).not.toContain("second-prevent-default");
  });

  it("lets the updater own process exit when a validated update is installing", async () => {
    const exits: number[] = [];
    const quitLifecycle = createQuitLifecycle({
      app: { exit: (code) => exits.push(code) },
      closeTransportSessions: () => {},
      stopDesktopManagedDaemonIfNeeded: async () => ({ kind: "not_owned" }),
      installAppUpdateOnQuit: async () => true,
      createUpdateDeadlineSignal: () => new AbortController().signal,
      onStopError: () => {},
      onUpdateError: () => {},
    });

    quitLifecycle.handleBeforeQuit({ preventDefault: () => {} });
    await waitForQuitLifecycle();
    quitLifecycle.handleBeforeQuitForUpdate();
    await waitForQuitLifecycle();

    expect(exits).toEqual([]);
  });

  it("recognizes a repeated quit as updater handoff", async () => {
    const exits: number[] = [];
    let preventedQuitCount = 0;
    const quitLifecycle = createQuitLifecycle({
      app: { exit: (code) => exits.push(code) },
      closeTransportSessions: () => {},
      stopDesktopManagedDaemonIfNeeded: async () => ({ kind: "not_owned" }),
      installAppUpdateOnQuit: async () => true,
      createUpdateDeadlineSignal: () => new AbortController().signal,
      onStopError: () => {},
      onUpdateError: () => {},
    });

    quitLifecycle.handleBeforeQuit({ preventDefault: () => preventedQuitCount++ });
    await waitForQuitLifecycle();
    quitLifecycle.handleBeforeQuit({ preventDefault: () => preventedQuitCount++ });
    await waitForQuitLifecycle();

    expect(preventedQuitCount).toBe(1);
    expect(exits).toEqual([]);
  });

  it("exits when the updater does not take ownership before its deadline", async () => {
    const revalidationDeadline = new AbortController();
    const handoffDeadline = new AbortController();
    let deadlineCount = 0;
    const exits: number[] = [];
    const quitLifecycle = createQuitLifecycle({
      app: { exit: (code) => exits.push(code) },
      closeTransportSessions: () => {},
      stopDesktopManagedDaemonIfNeeded: async () => ({ kind: "not_owned" }),
      installAppUpdateOnQuit: async () => true,
      createUpdateDeadlineSignal: () =>
        deadlineCount++ === 0 ? revalidationDeadline.signal : handoffDeadline.signal,
      onStopError: () => {},
      onUpdateError: () => {},
    });

    quitLifecycle.handleBeforeQuit({ preventDefault: () => {} });
    await waitForQuitLifecycle();
    handoffDeadline.abort();
    await waitForQuitLifecycle();

    expect(exits).toEqual([0]);
  });

  it("does not intercept a quit started by a manual update", () => {
    const events: string[] = [];
    const quitLifecycle = createQuitLifecycle({
      app: { exit: (code) => events.push(`exit:${code}`) },
      closeTransportSessions: () => events.push("close-transports"),
      stopDesktopManagedDaemonIfNeeded: async () => {
        events.push("stop-daemon");
        return { kind: "not_owned" };
      },
      installAppUpdateOnQuit: async () => {
        events.push("revalidate-update");
        return false;
      },
      createUpdateDeadlineSignal: () => new AbortController().signal,
      onStopError: () => events.push("stop-error"),
      onUpdateError: () => events.push("update-error"),
    });

    quitLifecycle.handleBeforeQuitForUpdate();
    quitLifecycle.handleBeforeQuit({
      preventDefault: () => events.push("prevent-default"),
    });

    expect(events).toEqual(["close-transports"]);
  });

  it("exits when update revalidation reaches its deadline", async () => {
    const deadline = new AbortController();
    const updateDecision = deferred<boolean>();
    const exits: number[] = [];
    const quitLifecycle = createQuitLifecycle({
      app: { exit: (code) => exits.push(code) },
      closeTransportSessions: () => {},
      stopDesktopManagedDaemonIfNeeded: async () => ({ kind: "not_owned" }),
      installAppUpdateOnQuit: () => updateDecision.promise,
      createUpdateDeadlineSignal: () => deadline.signal,
      onStopError: () => {},
      onUpdateError: () => {},
    });

    quitLifecycle.handleBeforeQuit({ preventDefault: () => {} });
    await waitForQuitLifecycle();
    deadline.abort();
    await waitForQuitLifecycle();

    expect(exits).toEqual([0]);

    updateDecision.resolve(true);
    await waitForQuitLifecycle();
    expect(exits).toEqual([0]);
  });
});
