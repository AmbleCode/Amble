import { afterEach, expect, test, vi } from "vitest";
import { createArchiveRuntime } from "./runtime.vscode";
import { ARCHIVE_RUNTIME_ASSET_LIMIT } from "./worker-runtime";
import type { ArchiveWorkerRequest, ArchiveWorkerResponse } from "./worker-runtime";

function setup() {
  const workers: WorkerDouble[] = [];
  const constructed = vi.fn();
  class WorkerDouble {
    readonly postMessage = vi.fn(
      (_request: ArchiveWorkerRequest, _transfer: Transferable[]) => undefined,
    );
    readonly terminate = vi.fn();
    private listeners = new Map<string, (event: MessageEvent<ArchiveWorkerResponse>) => void>();
    constructor(readonly url: string) {
      workers.push(this);
      constructed();
    }
    addEventListener(type: string, listener: (event: MessageEvent<ArchiveWorkerResponse>) => void) {
      this.listeners.set(type, listener);
    }
    complete() {
      this.listeners.get("message")?.(
        new MessageEvent("message", {
          data: { ok: true, result: { members: [] } },
        }),
      );
    }
  }
  vi.stubGlobal("Worker", WorkerDouble);
  vi.stubGlobal(
    "__AMBLE_STUDIO_RESOURCE_ROOT__",
    "https://resources.example/extension/dist/studio",
  );
  const create = vi
    .spyOn(URL, "createObjectURL")
    .mockReturnValue("blob:https://webview.example/owned");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  const fetchAsset = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(new Uint8Array([1, 2, 3])),
  );
  vi.stubGlobal("fetch", fetchAsset);
  return { workers, create, revoke, fetchAsset, constructed };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("fetches only fixed HTTPS packaged assets without credentials and transfers both snapshots", async () => {
  const fixture = setup();
  const bytes = new Uint8Array([7, 8]);
  const pending = createArchiveRuntime().scan(bytes, "member.txt");
  await vi.waitFor(() => expect(fixture.workers).toHaveLength(1));
  expect(fixture.fetchAsset.mock.calls.map((call) => String(call[0]))).toEqual([
    "https://resources.example/extension/dist/studio/archive-preview/decoder.js",
    "https://resources.example/extension/dist/studio/archive-preview/libarchive.wasm",
  ]);
  for (const call of fixture.fetchAsset.mock.calls)
    expect(call[1]).toEqual({
      credentials: "omit",
      redirect: "error",
      signal: expect.any(AbortSignal),
    });
  expect(fixture.workers[0].url).toBe("blob:https://webview.example/owned");
  const [request, transfer] = fixture.workers[0].postMessage.mock.calls[0];
  if (!("wasmBinary" in request)) throw new Error("Missing binary WASM message");
  expect(request.bytes).toEqual(bytes);
  expect(request.bytes).not.toBe(bytes);
  expect(request.selected).toBe("member.txt");
  expect(request.wasmBinary).toEqual(new Uint8Array([1, 2, 3]));
  expect(request).not.toHaveProperty("wasmUrl");
  expect(transfer).toEqual([request.bytes.buffer, request.wasmBinary.buffer]);
  fixture.workers[0].complete();
  expect(await pending).toEqual({ members: [] });
  expect(fixture.workers[0].terminate).toHaveBeenCalledOnce();
  expect(fixture.revoke).toHaveBeenCalledExactlyOnceWith("blob:https://webview.example/owned");
});

test.each([
  undefined,
  "http://resources.example/studio",
  "https://user:password@resources.example/studio",
  "https://resources.example/studio?other=1",
  "https://resources.example/studio#other",
  "relative/studio",
])("invalid resource root %s refuses before fetch or worker construction", async (root) => {
  const fixture = setup();
  vi.stubGlobal("__AMBLE_STUDIO_RESOURCE_ROOT__", root);
  await expect(createArchiveRuntime().scan(new Uint8Array([1]))).rejects.toMatchObject({
    code: "ARCHIVE_RUNTIME_REQUIRED",
  });
  expect(fixture.fetchAsset).not.toHaveBeenCalled();
  expect(fixture.create).not.toHaveBeenCalled();
  expect(fixture.workers).toHaveLength(0);
});

test.each(["declared", "streamed", "empty", "missing"])(
  "%s asset denial never constructs a worker",
  async (failure) => {
    const fixture = setup();
    const cancel = vi.fn();
    fixture.fetchAsset.mockImplementation(async () => {
      if (failure === "missing") return new Response("missing", { status: 404 });
      if (failure === "empty") return new Response(new Uint8Array());
      if (failure === "declared")
        return new Response("small", {
          headers: { "content-length": String(ARCHIVE_RUNTIME_ASSET_LIMIT + 1) },
        });
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(ARCHIVE_RUNTIME_ASSET_LIMIT + 1));
          },
          cancel,
        }),
      );
    });
    await expect(createArchiveRuntime().scan(new Uint8Array([1]))).rejects.toMatchObject({
      code: "ARCHIVE_RUNTIME_REQUIRED",
    });
    expect(fixture.create).not.toHaveBeenCalled();
    expect(fixture.workers).toHaveLength(0);
    if (failure === "streamed") expect(cancel).toHaveBeenCalled();
  },
);

test("cancellation during held asset fetch rejects promptly and late responses cannot start a worker", async () => {
  const fixture = setup();
  const controller = new AbortController();
  const responses: ((response: Response) => void)[] = [];
  fixture.fetchAsset.mockImplementation(
    () =>
      new Promise((resolve) => {
        responses.push(resolve);
      }),
  );
  const pending = createArchiveRuntime(controller.signal).scan(new Uint8Array([1]));
  const rejected = expect(pending).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
  expect(responses).toHaveLength(2);
  controller.abort();
  await rejected;
  for (const respond of responses) respond(new Response("late"));
  await Promise.resolve();
  await Promise.resolve();
  expect(fixture.create).not.toHaveBeenCalled();
  expect(fixture.workers).toHaveLength(0);
});

test.each(["throw", "abort"])("worker construction %s releases its Blob URL", async (failure) => {
  const fixture = setup();
  const controller = new AbortController();
  fixture.constructed.mockImplementation(() => {
    if (failure === "throw") throw new Error("private constructor details");
    controller.abort();
  });
  await expect(
    createArchiveRuntime(controller.signal).scan(new Uint8Array([1])),
  ).rejects.toMatchObject({
    code: failure === "throw" ? "ARCHIVE_RUNTIME_REQUIRED" : "ARCHIVE_CANCELLED",
  });
  await Promise.resolve();
  expect(fixture.revoke).toHaveBeenCalledExactlyOnceWith("blob:https://webview.example/owned");
  if (failure === "abort") {
    expect(fixture.workers[0].terminate).toHaveBeenCalledOnce();
    expect(fixture.workers[0].postMessage).not.toHaveBeenCalled();
  }
});
