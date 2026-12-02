import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import NativeAbortController from "abort-controller/dist/abort-controller";
import { restartHostAndWait, updateHostAndWait } from "./host-lifecycle";

const worker = (pid: number, version = "1.0.0") => ({ pid, version, serverId: "daemon" });

describe("React Native host lifecycle cancellation", () => {
  beforeEach(() => vi.stubGlobal("AbortController", NativeAbortController));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test.each([false, true])(
    "a native signal confirms replacement with lost acknowledgement %s",
    async (lostAcknowledgement) => {
      const controller = new AbortController();
      expect("throwIfAborted" in controller.signal).toBe(false);
      expect("reason" in controller.signal).toBe(false);
      const getStatus = vi.fn().mockResolvedValueOnce(worker(10)).mockResolvedValue(worker(11));
      const restartServer = vi.fn(async () => {
        if (lostAcknowledgement) {
          throw Object.assign(new Error("Disconnected"), { code: "DAEMON_CONNECTION_LOST" });
        }
      });
      await restartHostAndWait("daemon", "setup", {
        signal: controller.signal,
        getStatus,
        restartServer,
      });
      expect(restartServer).toHaveBeenCalledOnce();
      expect(getStatus).toHaveBeenCalledTimes(2);
    },
  );

  test("an already cancelled native signal prevents status and restart requests", async () => {
    const controller = new AbortController();
    controller.abort();
    const getStatus = vi.fn();
    const restartServer = vi.fn();
    await expect(
      restartHostAndWait("daemon", "setup", {
        signal: controller.signal,
        getStatus,
        restartServer,
      }),
    ).rejects.toMatchObject({ name: "AbortError", message: "Host operation cancelled" });
    expect(getStatus).not.toHaveBeenCalled();
    expect(restartServer).not.toHaveBeenCalled();
  });

  test("native cancellation during preflight prevents the restart request", async () => {
    const controller = new AbortController();
    const restartServer = vi.fn();
    await expect(
      restartHostAndWait("daemon", "setup", {
        signal: controller.signal,
        getStatus: async () => {
          controller.abort();
          return worker(10);
        },
        restartServer,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(restartServer).not.toHaveBeenCalled();
  });

  test("native cancellation while awaiting replacement rejects its late ready status", async () => {
    const controller = new AbortController();
    let started!: () => void;
    let complete!: (status: ReturnType<typeof worker>) => void;
    const reading = new Promise<void>((resolve) => {
      started = resolve;
    });
    const getStatus = vi
      .fn()
      .mockResolvedValueOnce(worker(10))
      .mockImplementationOnce(() => {
        started();
        return new Promise((resolve) => {
          complete = resolve;
        });
      });
    const restartServer = vi.fn(async () => {});
    const result = restartHostAndWait("daemon", "setup", {
      signal: controller.signal,
      getStatus,
      restartServer,
    }).catch((error: unknown) => error);
    await reading;
    controller.abort();
    complete(worker(11));
    await expect(result).resolves.toMatchObject({ cause: { name: "AbortError" } });
    expect(restartServer).toHaveBeenCalledOnce();
    expect(getStatus).toHaveBeenCalledTimes(2);
  });

  test("native cancellation between polls prevents another replacement status request", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const getStatus = vi.fn().mockResolvedValue(worker(10));
    const result = restartHostAndWait("daemon", "setup", {
      signal: controller.signal,
      getStatus,
      restartServer: async () => {},
    }).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(0);
    expect(getStatus).toHaveBeenCalledTimes(2);
    controller.abort();
    await vi.advanceTimersByTimeAsync(250);
    await expect(result).resolves.toMatchObject({ cause: { name: "AbortError" } });
    expect(getStatus).toHaveBeenCalledTimes(2);
  });

  test("a native signal retains replacement version confirmation after update", async () => {
    const controller = new AbortController();
    const getStatus = vi
      .fn()
      .mockResolvedValueOnce(worker(10))
      .mockResolvedValue(worker(11, "2.0.0"));
    await expect(
      updateHostAndWait("daemon", {
        signal: controller.signal,
        getStatus,
        updateDaemon: async () => ({ success: true, error: null, newVersion: "2.0.0" }),
      }),
    ).resolves.toEqual({ workerVersion: "2.0.0" });
  });
});

test.each([new Error("Web cancellation"), "Web cancellation", null])(
  "a web signal preserves its exact cancellation reason: %s",
  async (reason) => {
    const controller = new AbortController();
    controller.abort(reason);
    const getStatus = vi.fn();
    const restartServer = vi.fn();
    await expect(
      restartHostAndWait("daemon", "setup", {
        signal: controller.signal,
        getStatus,
        restartServer,
      }),
    ).rejects.toBe(reason);
    expect(getStatus).not.toHaveBeenCalled();
    expect(restartServer).not.toHaveBeenCalled();
  },
);
