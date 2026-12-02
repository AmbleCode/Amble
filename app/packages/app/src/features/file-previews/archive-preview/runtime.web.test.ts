import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { afterEach, expect, test, vi } from "vitest";
import { createArchiveRuntime } from "./runtime.web";
const require = createRequire(import.meta.url);
const babel = require("@babel/core");
const collectDependencies =
  require("@expo/metro-config/build/transform-worker/collect-dependencies").default;
function dependencies(source: string) {
  const result = babel.transformSync(source, {
    filename: "runtime.web.ts",
    ast: true,
    configFile: false,
    babelrc: false,
    plugins: [
      require.resolve("@babel/plugin-transform-typescript"),
      require.resolve("@babel/plugin-transform-modules-commonjs"),
    ],
  });
  return collectDependencies(result.ast, {
    asyncRequireModulePath: "metro-runtime",
    dynamicRequires: "reject",
    inlineableCalls: [],
    keepRequireNames: true,
    allowOptionalDependencies: false,
    unstable_allowRequireContext: false,
    unstable_isESMImportAtSource: null,
  }).dependencies.map((dependency: { name: string }) => dependency.name);
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
test("Expo Metro keeps the public decoder URL out of its source module graph", () => {
  const source = readFileSync(new URL("./runtime.web.ts", import.meta.url), "utf8");
  expect(dependencies(source)).not.toContain("/archive-preview/decoder.js");
  // Prove the installed collector reproduces the failing constructor, not just a text match.
  expect(
    dependencies('new Worker(new URL("/archive-preview/decoder.js", location.href));'),
  ).toContain("/archive-preview/decoder.js");
});
test("public worker receives a same-origin URL, isolated input copy and is disposed on cancellation", async () => {
  const listeners = new Map<string, (event: MessageEvent) => void>();
  const terminate = vi.fn();
  const send = vi.fn();
  let workerUrl: string | undefined;
  class TestWorker {
    constructor(url: string) {
      workerUrl = url;
    }
    addEventListener(type: string, listener: (event: MessageEvent) => void) {
      listeners.set(type, listener);
    }
    terminate = terminate;
    postMessage = send;
  }
  vi.stubGlobal("Worker", TestWorker);
  vi.stubGlobal("location", { href: "http://localhost:8082/nested/workspace" });
  const controller = new AbortController(),
    bytes = new Uint8Array([1, 2, 3]);
  const pending = createArchiveRuntime(controller.signal).scan(bytes);
  const rejection = expect(pending).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
  expect(workerUrl).toBe("http://localhost:8082/archive-preview/decoder.js");
  expect(send.mock.calls[0][0].bytes).toEqual(bytes);
  expect(send.mock.calls[0][0].bytes).not.toBe(bytes);
  expect(send.mock.calls[0][0].wasmUrl).toBe(
    "http://localhost:8082/archive-preview/libarchive.wasm",
  );
  controller.abort();
  await rejection;
  expect(terminate).toHaveBeenCalledOnce();
});
test("public worker result and timeout both dispose their worker without loosening its deadline", async () => {
  vi.useFakeTimers();
  const listeners = new Map<string, (event: MessageEvent) => void>(),
    terminate = vi.fn();
  class TestWorker {
    addEventListener(type: string, listener: (event: MessageEvent) => void) {
      listeners.set(type, listener);
    }
    terminate = terminate;
    postMessage() {}
  }
  vi.stubGlobal("Worker", TestWorker);
  vi.stubGlobal("location", { href: "http://localhost:8082/" });
  const runtime = createArchiveRuntime();
  const completed = runtime.scan(new Uint8Array([1]));
  listeners.get("message")!({ data: { ok: true, result: { members: [] } } } as MessageEvent);
  expect(await completed).toEqual({ members: [] });
  const timed = runtime.scan(new Uint8Array([2])),
    rejected = expect(timed).rejects.toMatchObject({ code: "ARCHIVE_TIMEOUT" });
  await vi.advanceTimersByTimeAsync(10000);
  await rejected;
  expect(terminate).toHaveBeenCalledTimes(2);
});
