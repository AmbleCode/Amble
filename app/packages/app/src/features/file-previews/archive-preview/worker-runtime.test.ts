import { afterEach, expect, test, vi } from "vitest";
import { ARCHIVE_LIMITS } from "./archive-core";
import { createArchiveWorkerRuntime } from "./worker-runtime";
import type {
  ArchiveWorker,
  ArchiveWorkerHandle,
  ArchiveWorkerRequest,
  ArchiveWorkerResponse,
} from "./worker-runtime";

class WorkerDouble implements ArchiveWorker {
  readonly postMessage = vi.fn(
    (_request: ArchiveWorkerRequest, _transfer: Transferable[]) => undefined,
  );
  readonly terminate = vi.fn();
  private listeners = new Map<string, (event: MessageEvent<ArchiveWorkerResponse>) => void>();
  addEventListener(type: string, listener: (event: MessageEvent<ArchiveWorkerResponse>) => void) {
    this.listeners.set(type, listener);
  }
  message(data: ArchiveWorkerResponse) {
    this.listeners.get("message")?.(new MessageEvent("message", { data }));
  }
  error() {
    this.listeners.get("error")?.(new MessageEvent("error"));
  }
}
function handle(): ArchiveWorkerHandle & { worker: WorkerDouble } {
  return {
    worker: new WorkerDouble(),
    wasm: { wasmUrl: "https://app.example/archive-preview/libarchive.wasm" },
    release: vi.fn(),
  };
}
function deferred() {
  let resolve!: (value: ArchiveWorkerHandle) => void;
  const promise = new Promise<ArchiveWorkerHandle>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
afterEach(() => vi.useRealTimers());

test("synchronous startup immediately posts an isolated snapshot and preserves selected data", async () => {
  const owned = handle();
  const bytes = new Uint8Array([1, 2, 3]);
  const runtime = createArchiveWorkerRuntime({
    isAvailable: () => true,
    startWorker: () => owned,
  });
  const pending = runtime.scan(bytes, "folder/member.txt");
  expect(owned.worker.postMessage).toHaveBeenCalledOnce();
  const [message, transfer] = owned.worker.postMessage.mock.calls[0];
  expect(message.bytes).toEqual(bytes);
  expect(message.bytes).not.toBe(bytes);
  expect(message.selected).toBe("folder/member.txt");
  expect(message).toHaveProperty("wasmUrl", "https://app.example/archive-preview/libarchive.wasm");
  expect(transfer).toEqual([message.bytes.buffer]);
  const selected = new Uint8Array([7]);
  owned.worker.message({ ok: true, result: { members: [], selected } });
  expect(await pending).toEqual({ members: [], selected });
  owned.worker.error();
  expect(owned.worker.terminate).toHaveBeenCalledOnce();
  expect(owned.release).toHaveBeenCalledOnce();
});

test("an asynchronous startup retains the input snapshot made at scan admission", async () => {
  const ready = deferred();
  const owned = handle();
  owned.wasm = { wasmBinary: new Uint8Array([4, 5]) };
  const bytes = new Uint8Array([1, 2]);
  const runtime = createArchiveWorkerRuntime({
    isAvailable: () => true,
    startWorker: () => ready.promise,
  });
  const pending = runtime.scan(bytes);
  bytes.fill(9);
  ready.resolve(owned);
  await Promise.resolve();
  const [message, transfer] = owned.worker.postMessage.mock.calls[0];
  if (!("wasmBinary" in message)) throw new Error("Missing binary WASM message");
  expect(message.bytes).toEqual(new Uint8Array([1, 2]));
  expect(message.wasmBinary).toEqual(new Uint8Array([4, 5]));
  expect(transfer).toEqual([message.bytes.buffer, message.wasmBinary.buffer]);
  owned.worker.message({ ok: true, result: { members: [] } });
  await pending;
});

test.each(["completion", "late-abort"])(
  "throwing cleanup preserves %s settlement and attempts both releases",
  async (action) => {
    const controller = new AbortController();
    const owned = handle();
    const ready = deferred();
    owned.worker.terminate.mockImplementation(() => {
      throw new Error("retired worker");
    });
    const release = vi.fn(() => {
      throw new Error("retired URL");
    });
    owned.release = release;
    const pending = createArchiveWorkerRuntime({
      signal: controller.signal,
      isAvailable: () => true,
      startWorker: () => (action === "completion" ? owned : ready.promise),
    }).scan(new Uint8Array([1]));
    if (action === "completion") {
      owned.worker.message({ ok: true, result: { members: [] } });
      expect(await pending).toEqual({ members: [] });
    } else {
      const rejected = expect(pending).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
      controller.abort();
      await rejected;
      ready.resolve(owned);
      await Promise.resolve();
    }
    expect(owned.worker.terminate).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  },
);

test.each(["abort", "timeout"])(
  "pending startup %s rejects promptly and disposes late handles",
  async (action) => {
    vi.useFakeTimers();
    const ready = deferred();
    const owned = handle();
    const controller = new AbortController();
    let loadingSignal: AbortSignal | undefined;
    const runtime = createArchiveWorkerRuntime({
      signal: controller.signal,
      isAvailable: () => true,
      startWorker(signal) {
        loadingSignal = signal;
        return ready.promise;
      },
    });
    const pending = runtime.scan(new Uint8Array([1]));
    const rejected = expect(pending).rejects.toMatchObject({
      code: action === "abort" ? "ARCHIVE_CANCELLED" : "ARCHIVE_TIMEOUT",
    });
    if (action === "abort") controller.abort();
    else await vi.advanceTimersByTimeAsync(10000);
    await rejected;
    expect(loadingSignal?.aborted).toBe(true);
    ready.resolve(owned);
    await Promise.resolve();
    expect(owned.worker.postMessage).not.toHaveBeenCalled();
    expect(owned.worker.terminate).toHaveBeenCalledOnce();
    expect(owned.release).toHaveBeenCalledOnce();
  },
);

test("asset loading consumes the same ten-second worker deadline", async () => {
  vi.useFakeTimers();
  const ready = deferred();
  const owned = handle();
  const pending = createArchiveWorkerRuntime({
    isAvailable: () => true,
    startWorker: () => ready.promise,
  }).scan(new Uint8Array([1]));
  const rejected = expect(pending).rejects.toMatchObject({ code: "ARCHIVE_TIMEOUT" });
  await vi.advanceTimersByTimeAsync(9000);
  ready.resolve(owned);
  await Promise.resolve();
  expect(owned.worker.postMessage).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(999);
  expect(owned.worker.terminate).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await rejected;
  expect(owned.worker.terminate).toHaveBeenCalledOnce();
  expect(owned.release).toHaveBeenCalledOnce();
});

test("pre-abort and oversized inputs do not start resource loading", async () => {
  const controller = new AbortController();
  const startWorker = vi.fn(() => handle());
  controller.abort();
  await expect(
    createArchiveWorkerRuntime({
      signal: controller.signal,
      isAvailable: () => true,
      startWorker,
    }).scan(new Uint8Array([1])),
  ).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
  await expect(
    createArchiveWorkerRuntime({
      isAvailable: () => true,
      startWorker,
    }).scan(new Uint8Array(ARCHIVE_LIMITS.input + 1)),
  ).rejects.toMatchObject({ code: "ARCHIVE_INPUT_LIMIT" });
  expect(startWorker).not.toHaveBeenCalled();
});

test("abort during synchronous startup disposes the arriving worker without sending input", async () => {
  const controller = new AbortController();
  const owned = handle();
  const pending = createArchiveWorkerRuntime({
    signal: controller.signal,
    isAvailable: () => true,
    startWorker() {
      controller.abort();
      return owned;
    },
  }).scan(new Uint8Array([1]));
  await expect(pending).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
  expect(owned.worker.postMessage).not.toHaveBeenCalled();
  expect(owned.worker.terminate).toHaveBeenCalledOnce();
  expect(owned.release).toHaveBeenCalledOnce();
});

test.each(["construction", "post", "worker-error", "decode-error"])(
  "%s failure retains disposal and safe diagnostics",
  async (failure) => {
    const owned = handle();
    if (failure === "post")
      owned.worker.postMessage.mockImplementation(() => {
        throw new Error("private");
      });
    const pending = createArchiveWorkerRuntime({
      isAvailable: () => true,
      startWorker() {
        if (failure === "construction") throw new Error("private");
        return owned;
      },
    }).scan(new Uint8Array([1]));
    if (failure === "worker-error") owned.worker.error();
    if (failure === "decode-error")
      owned.worker.message({
        ok: false,
        code: "ARCHIVE_MALFORMED",
        message: "The archive is malformed.",
      });
    await expect(pending).rejects.toMatchObject({
      code: failure === "decode-error" ? "ARCHIVE_MALFORMED" : "ARCHIVE_RUNTIME_REQUIRED",
    });
    if (failure !== "construction") {
      expect(owned.worker.terminate).toHaveBeenCalledOnce();
      expect(owned.release).toHaveBeenCalledOnce();
    }
  },
);
