import { EventEmitter } from "node:events";
import type { App, BrowserWindow } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  installRendererRecovery,
  observeChildProcessFailures,
  observeMainProcessExceptions,
  UNRESPONSIVE_DELAY_MS,
} from "./index.js";

function fixture() {
  let quitting = false;
  let destroyed = false;
  let url = "paseo://app/open-project";
  let type = "window";
  const contents = Object.assign(new EventEmitter(), {
    id: 8,
    getType: () => type,
    getURL: () => url,
    isDestroyed: () => destroyed,
  });
  const win = Object.assign(new EventEmitter(), {
    id: 7,
    webContents: contents,
    isDestroyed: () => destroyed,
    isVisible: () => true,
    show: vi.fn(),
  });
  let reply!: (result: { response: number }) => void;
  const showMessageBox = vi.fn().mockImplementation(
    () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
  );
  const record = vi.fn(() => true);
  const reload = vi.fn<(unresponsive: boolean) => void | Promise<unknown>>();
  const recovery = installRendererRecovery({
    window: win as unknown as BrowserWindow,
    expectedAppUrl: "paseo://app",
    dialog: { showMessageBox },
    record,
    isQuitting: () => quitting,
    reload,
  });
  const gone = (reason = "crashed", exitCode = 139) =>
    contents.emit("render-process-gone", {}, { reason, exitCode });
  return {
    win,
    contents,
    record,
    reload,
    showMessageBox,
    recovery,
    gone,
    reply: (response: number) => reply({ response }),
    setQuitting: () => {
      quitting = true;
    },
    setDestroyed: () => {
      destroyed = true;
    },
    setURL: (value: string) => {
      url = value;
    },
    setType: (value: string) => {
      type = value;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("application window recovery", () => {
  it("prompts only after sustained nonresponse; Wait never reloads", async () => {
    const f = fixture();
    f.win.emit("unresponsive");
    await vi.advanceTimersByTimeAsync(UNRESPONSIVE_DELAY_MS - 1);
    expect(f.showMessageBox).not.toHaveBeenCalled();
    f.win.emit("unresponsive"); // Repeated events must not postpone the original deadline.
    await vi.advanceTimersByTimeAsync(1);
    expect(f.showMessageBox).toHaveBeenCalledTimes(1);
    expect(f.showMessageBox.mock.calls[0]![1]).toMatchObject({
      message: "Amble is not responding",
      buttons: ["Wait", "Reload window"],
      defaultId: 0,
      cancelId: 0,
    });
    f.win.emit("unresponsive");
    await vi.advanceTimersByTimeAsync(UNRESPONSIVE_DELAY_MS);
    expect(f.showMessageBox).toHaveBeenCalledTimes(1);
    f.reply(0);
    await Promise.resolve();
    expect(f.reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(UNRESPONSIVE_DELAY_MS);
    expect(f.showMessageBox).toHaveBeenCalledTimes(2);
    f.recovery.dispose();
  });

  it("cancels a transient freeze and fences a late Reload choice after responsive", async () => {
    const f = fixture();
    f.win.emit("unresponsive");
    f.win.emit("responsive");
    await vi.advanceTimersByTimeAsync(UNRESPONSIVE_DELAY_MS);
    expect(f.showMessageBox).not.toHaveBeenCalled();
    f.win.emit("unresponsive");
    await vi.advanceTimersByTimeAsync(UNRESPONSIVE_DELAY_MS);
    const signal = f.showMessageBox.mock.calls[0]![1].signal;
    f.win.emit("responsive");
    expect(signal.aborted).toBe(true);
    f.reply(1);
    await Promise.resolve();
    expect(f.reload).not.toHaveBeenCalled();
  });

  it("reloads only by explicit choice for a freeze and bounds a reload that never loads", async () => {
    const f = fixture();
    f.win.emit("unresponsive");
    await vi.advanceTimersByTimeAsync(UNRESPONSIVE_DELAY_MS);
    f.reply(1);
    await Promise.resolve();
    expect(f.reload).toHaveBeenCalledTimes(1);
    expect(f.reload).toHaveBeenCalledWith(true);
    f.gone("killed", 1); // User-authorized renderer restart must not trigger another reload.
    expect(f.reload).toHaveBeenCalledTimes(1);
    expect(f.record).toHaveBeenCalledWith({ event: "reload-manual", windowId: 7 });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(f.showMessageBox).toHaveBeenCalledTimes(2);
    expect(f.record).toHaveBeenCalledWith({ event: "reload-timeout", windowId: 7 });
  });

  it("auto reloads once, then prompts for an immediate repeat without resetting on load", async () => {
    const f = fixture();
    f.gone("oom", 137);
    expect(f.record).toHaveBeenCalledWith({
      event: "render-process-gone",
      windowId: 7,
      reason: "oom",
      exitCode: 137,
    });
    expect(f.reload).toHaveBeenCalledTimes(1);
    f.contents.emit("did-finish-load");
    f.gone();
    expect(f.reload).toHaveBeenCalledTimes(1);
    expect(f.showMessageBox).toHaveBeenCalledTimes(1);
    f.reply(0);
    await Promise.resolve();
  });

  it("permits at most two automatic reloads in five minutes and recovers the budget later", async () => {
    const f = fixture();
    f.gone();
    f.contents.emit("did-finish-load");
    await vi.advanceTimersByTimeAsync(60_000);
    f.gone();
    f.contents.emit("did-finish-load");
    await vi.advanceTimersByTimeAsync(60_000);
    f.gone();
    expect(f.reload).toHaveBeenCalledTimes(2);
    f.reply(0);
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(180_000);
    f.gone();
    expect(f.reload).toHaveBeenCalledTimes(3);
  });

  it("does not recover clean exits, guests, external pages, shutdown or destroyed windows", () => {
    const clean = fixture();
    clean.gone("clean-exit", 0);
    const guest = fixture();
    guest.setType("webview");
    guest.gone();
    guest.win.emit("unresponsive");
    const external = fixture();
    external.setURL("https://evil.example/#secret");
    external.gone();
    const shutdown = fixture();
    shutdown.setQuitting();
    shutdown.gone();
    const destroyed = fixture();
    destroyed.setDestroyed();
    destroyed.gone();
    for (const f of [clean, guest, external, shutdown, destroyed]) {
      expect(f.reload).not.toHaveBeenCalled();
      expect(f.showMessageBox).not.toHaveBeenCalled();
    }
  });

  it("fences dialogs and timers when quitting, closing or disposing", async () => {
    for (const action of ["quit", "close", "dispose"] as const) {
      const f = fixture();
      f.win.emit("unresponsive");
      await vi.advanceTimersByTimeAsync(UNRESPONSIVE_DELAY_MS);
      if (action === "quit") f.setQuitting();
      if (action === "close") f.win.emit("close", { defaultPrevented: false });
      if (action === "dispose") f.recovery.dispose();
      f.reply(1);
      await Promise.resolve();
      expect(f.reload).not.toHaveBeenCalled();
      f.recovery.dispose();
    }
    expect(vi.getTimerCount()).toBe(0);
  });

  it("detaches every owned listener on window close or contents destruction", () => {
    for (const owner of ["window", "contents"]) {
      const f = fixture();
      f.win.emit("unresponsive");
      if (owner === "window") f.win.emit("closed");
      else f.contents.emit("destroyed");
      expect(f.win.eventNames()).toEqual([]);
      expect(f.contents.eventNames()).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it("handles main-frame failed loads but ignores subframes, aborted and external loads", () => {
    const f = fixture();
    f.contents.emit("did-fail-load", {}, -105, "secret", "paseo://app/path#token", false);
    f.contents.emit("did-fail-load", {}, -3, "secret", "paseo://app/path", true);
    f.contents.emit("did-fail-load", {}, -105, "secret", "https://external.example", true);
    expect(f.showMessageBox).not.toHaveBeenCalled();
    f.contents.emit(
      "did-fail-load",
      {},
      -105,
      "C:/Users/secret/api-key",
      "paseo://app/path#token",
      true,
    );
    f.recovery.initialLoadFailed();
    expect(f.showMessageBox).toHaveBeenCalledTimes(1);
    expect(f.record).toHaveBeenCalledWith({ event: "did-fail-load", windowId: 7, errorCode: -105 });
    expect(JSON.stringify(f.record.mock.calls)).not.toContain("secret");
  });

  it("ignores initial navigation cancellation and offers recovery for an empty failed first load", () => {
    const f = fixture();
    f.recovery.initialLoadFailed({ code: "ERR_ABORTED" });
    expect(f.showMessageBox).not.toHaveBeenCalled();
    f.setURL("");
    f.recovery.initialLoadFailed(new Error("private"));
    expect(f.showMessageBox).toHaveBeenCalledTimes(1);
  });

  it("shows a reload rejection without allowing a stale rejection to affect another attempt", async () => {
    const f = fixture();
    let reject!: () => void;
    f.reload.mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = () => fail(new Error("private"));
        }),
    );
    f.gone();
    f.contents.emit("did-finish-load");
    reject();
    await Promise.resolve();
    expect(f.showMessageBox).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    f.reload.mockRejectedValueOnce(new Error("private"));
    f.gone();
    await Promise.resolve();
    expect(f.showMessageBox).toHaveBeenCalledTimes(1);
  });

  it("retains recovery after a cancelled close and isolates other windows", async () => {
    const f = fixture();
    const other = fixture();
    f.win.emit("close", { defaultPrevented: true });
    await Promise.resolve();
    f.gone();
    expect(f.reload).toHaveBeenCalledTimes(1);
    expect(other.reload).not.toHaveBeenCalled();
  });

  it("records child failures without reloading any window and disposes the observer", () => {
    const app = new EventEmitter();
    const f = fixture();
    const stop = observeChildProcessFailures(app as unknown as App, f.record);
    app.emit(
      "child-process-gone",
      {},
      { type: "GPU", reason: "crashed", exitCode: 9, name: "secret/path", serviceName: "token" },
    );
    expect(f.record).toHaveBeenCalledWith({
      event: "child-process-gone",
      processType: "GPU",
      reason: "crashed",
      exitCode: 9,
    });
    expect(f.reload).not.toHaveBeenCalled();
    stop();
    expect(app.listenerCount("child-process-gone")).toBe(0);
  });

  it("records main-process fatal evidence without installing an error policy", () => {
    const appEvents = new EventEmitter();
    const f = fixture();
    const stop = observeMainProcessExceptions(appEvents as unknown as NodeJS.Process, f.record);
    appEvents.emit(
      "uncaughtExceptionMonitor",
      new Error("C:/Users/PRIVATE/token"),
      "unhandledRejection",
    );
    expect(f.record).toHaveBeenCalledWith({
      event: "main-uncaught-exception",
      origin: "unhandledRejection",
    });
    expect(JSON.stringify(f.record.mock.calls)).not.toContain("PRIVATE");
    expect(appEvents.listenerCount("uncaughtException")).toBe(0);
    stop();
    expect(appEvents.listenerCount("uncaughtExceptionMonitor")).toBe(0);
  });

  it("contains dialog rejection and logging failure", async () => {
    const f = fixture();
    f.record.mockImplementation(() => {
      throw new Error("private");
    });
    f.showMessageBox.mockRejectedValueOnce(new Error("private"));
    f.win.emit("unresponsive");
    await vi.advanceTimersByTimeAsync(UNRESPONSIVE_DELAY_MS);
    expect(f.reload).not.toHaveBeenCalled();
    f.recovery.dispose();
  });
});
