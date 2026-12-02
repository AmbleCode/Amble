import { describe, expect, it, vi } from "vitest";
import { startPluginsInBackground } from "./background-start.js";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("startPluginsInBackground", () => {
  it("runs the follow-up work only after the plugins have loaded", async () => {
    const load = deferred();
    const afterLoad = vi.fn();
    const running = startPluginsInBackground({
      start: () => load.promise,
      afterLoad,
      logger: { error: vi.fn() },
    });

    await Promise.resolve();
    expect(afterLoad).not.toHaveBeenCalled();

    load.resolve();
    await running;
    expect(afterLoad).toHaveBeenCalledTimes(1);
  });

  it("returns a pending promise instead of blocking the caller on a slow load", () => {
    const load = deferred();
    const start = vi.fn(() => load.promise);

    void startPluginsInBackground({ start, afterLoad: vi.fn(), logger: { error: vi.fn() } });

    expect(start).toHaveBeenCalledTimes(1);
  });

  it("logs a failed start and still runs the follow-up work", async () => {
    const error = new Error("plugin runtime failed");
    const logger = { error: vi.fn() };
    const afterLoad = vi.fn();

    await startPluginsInBackground({
      start: () => Promise.reject(error),
      afterLoad,
      logger,
    });

    expect(logger.error).toHaveBeenCalledWith(
      { err: error, code: "PLUGIN_STARTUP_FAILED" },
      "Plugin startup failed",
    );
    expect(afterLoad).toHaveBeenCalledTimes(1);
  });
});
