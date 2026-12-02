import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, expect, test, vi } from "vitest";
import type { OwnedPipedProcess, spawnOwnedPipedProcess } from "../../../utils/project-process.js";

const network = vi.hoisted(() => ({ occupied: false }));
vi.mock("node:net", () => ({
  createServer: () => {
    const server = new EventEmitter();
    return Object.assign(server, {
      listen(_options: unknown, listening: () => void) {
        queueMicrotask(() =>
          network.occupied ? server.emit("error", new Error("occupied")) : listening(),
        );
      },
      close(callback: () => void) {
        callback();
      },
    });
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  network.occupied = false;
});

async function fixture() {
  // Each host owns one process-wide lease. Isolate deliberate cleanup failures.
  vi.resetModules();
  const { startExpoMetro } = await import("./expo-metro.js");
  const controller = new AbortController();
  const stop = vi.fn(async () => {});
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null,
    signalCode: null,
    stop,
  }) as OwnedPipedProcess;
  const spawn = vi.fn<typeof spawnOwnedPipedProcess>(() => child);
  const fetch = vi.fn(async () => new Response("packager-status:running"));
  vi.stubGlobal("fetch", fetch);
  const input = {
    root: "/project",
    cli: "/project/node_modules/expo/bin/cli",
    environment: { PROJECT_SETTING: "kept" },
    signal: controller.signal,
    authorize: vi.fn(() => true),
  };
  return { startExpoMetro, input, controller, stop, child, spawn, fetch };
}

test("Metro runs only on loopback, retains one lease and awaits stop before reuse", async () => {
  const f = await fixture();
  const running = await f.startExpoMetro(f.input, f.spawn);
  expect(f.spawn).toHaveBeenCalledWith(
    process.execPath,
    [f.input.cli, "start", "--localhost", "--port", "8081"],
    { cwd: f.input.root, env: { PROJECT_SETTING: "kept", CI: "1", EXPO_NO_TELEMETRY: "1" } },
  );
  await expect(f.startExpoMetro(f.input, f.spawn)).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  let release!: () => void;
  f.stop.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const stopped = running.stop();
  expect(running.signal.aborted).toBe(true);
  await expect(f.startExpoMetro(f.input, f.spawn)).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  release();
  await stopped;
  f.stop.mockResolvedValue(undefined);
  const next = await f.startExpoMetro(f.input, f.spawn);
  await next.stop();
  expect(f.stop).toHaveBeenCalledTimes(2);
});

test("an occupied port fails before process startup or readiness probing", async () => {
  const f = await fixture();
  network.occupied = true;
  await expect(f.startExpoMetro(f.input, f.spawn)).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  expect(f.spawn).not.toHaveBeenCalled();
  expect(f.fetch).not.toHaveBeenCalled();
  network.occupied = false;
  await (await f.startExpoMetro(f.input, f.spawn)).stop();
});

test("authorization precedes startup and is rechecked after a readiness response", async () => {
  const f = await fixture();
  f.input.authorize.mockReturnValue(false);
  await expect(f.startExpoMetro(f.input, f.spawn)).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(f.spawn).not.toHaveBeenCalled();
  f.input.authorize.mockReturnValue(true);
  f.fetch.mockImplementation(async () => {
    f.controller.abort();
    return new Response("packager-status:running");
  });
  await expect(f.startExpoMetro(f.input, f.spawn)).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(f.stop).toHaveBeenCalledOnce();
});

test("ready process exit aborts its native lease and cleans its process tree", async () => {
  const f = await fixture();
  const running = await f.startExpoMetro(f.input, f.spawn);
  f.child.emit("exit", 1);
  await running.stop();
  expect(running.signal.aborted).toBe(true);
  expect(f.stop).toHaveBeenCalledOnce();
});

test("failed process cleanup keeps the host lease reserved", async () => {
  const f = await fixture();
  const running = await f.startExpoMetro(f.input, f.spawn);
  f.stop.mockRejectedValue(new Error("NATIVE_COMMAND_CLEANUP_FAILED"));
  await expect(running.stop()).rejects.toThrow("NATIVE_COMMAND_CLEANUP_FAILED");
  await expect(f.startExpoMetro(f.input, f.spawn)).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  expect(f.spawn).toHaveBeenCalledOnce();
  f.stop.mockResolvedValue(undefined);
  await running.stop();
  const recovered = await f.startExpoMetro(f.input, f.spawn);
  await recovered.stop();
});

test("oversized status responses are cancelled immediately and never become ready", async () => {
  const f = await fixture();
  vi.useFakeTimers();
  const cancel = vi.fn();
  let reads = 0;
  f.fetch.mockImplementation(async () => {
    let chunks = 0;
    return new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          reads++;
          if (chunks++ === 2) controller.close();
          else
            controller.enqueue(new TextEncoder().encode("packager-status:running with extra data"));
        },
        cancel,
      }),
    );
  });
  const opening = f.startExpoMetro(f.input, f.spawn);
  const result = expect(opening).rejects.toThrow("NATIVE_PREVIEW_FAILED");
  await vi.advanceTimersByTimeAsync(60_200);
  await result;
  expect(cancel).toHaveBeenCalled();
  expect(reads).toBeLessThanOrEqual(f.fetch.mock.calls.length * 2);
  expect(f.stop).toHaveBeenCalledOnce();
});

test("split status bytes are accepted only after the bounded body completes", async () => {
  const f = await fixture();
  f.fetch.mockResolvedValue(
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("packager-"));
          controller.enqueue(new TextEncoder().encode("status:running"));
          controller.close();
        },
      }),
    ),
  );
  const running = await f.startExpoMetro(f.input, f.spawn);
  expect(running.signal.aborted).toBe(false);
  await running.stop();
});

test("packager replacement awaits old cleanup and preserves the native session signal", async () => {
  const f = await fixture();
  const running = await f.startExpoMetro(f.input, f.spawn);
  let release!: () => void;
  f.stop.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const replacing = running.restart(new AbortController().signal);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  expect(f.spawn).toHaveBeenCalledOnce();
  expect(running.signal.aborted).toBe(false);
  // An exit emitted by the intentional old process teardown cannot revoke the session.
  f.child.emit("exit", 0);
  release();
  await replacing;
  expect(f.spawn).toHaveBeenCalledTimes(2);
  expect(running.signal.aborted).toBe(false);
  await running.stop();
});

test("stop during replacement prevents a new process and retains cleanup ownership", async () => {
  const f = await fixture();
  const running = await f.startExpoMetro(f.input, f.spawn);
  let release!: () => void;
  f.stop.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const replacing = running.restart(new AbortController().signal);
  const rejected = expect(replacing).rejects.toThrow();
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  const stopping = running.stop();
  release();
  await Promise.all([stopping, rejected]);
  expect(f.spawn).toHaveBeenCalledOnce();
  expect(running.signal.aborted).toBe(true);
});
