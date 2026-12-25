/// <reference types="vite/client" />
// The bundled Video Editor's auto-captions runtime, under the packaged desktop app's own content
// policy. The policy runs scripts only from the app's own origin (script-src has no blob:), so the
// desktop app serves the vendored runtime from there (/addon-runtime/video-editor/, see the
// desktop plugin-inventory/addon-runtime feature) and the engine finds and imports it. Here the
// test server stands in for the app's origin. The policy cannot be lifted once a document has it,
// so these tests have their own file.
import { beforeAll, expect, test } from "vitest";
import { applyPackagedRendererPolicy, packagedScriptSource } from "@/test/packaged-renderer-policy";
import type { BrowserWindow } from "../../../../../../extensions/video-editor/client/dom";
import { findShippedCaptionRuntime } from "../../../../../../extensions/video-editor/client/captions/engine";
// oxlint-disable-next-line import/default, import/no-named-as-default -- Vite's ?url suffix supplies the default export (the file's address).
import runtimeUrl from "../../../../../../extensions/video-editor/vendor/transformers-amble.js?url";

beforeAll(() => {
  applyPackagedRendererPolicy(["connect-src"], [packagedScriptSource()]);
});

const browser = window as unknown as BrowserWindow;

test("the packaged policy refuses to run code from a blob address", async () => {
  const url = URL.createObjectURL(
    new Blob(["export const ran = true;"], { type: "text/javascript" }),
  );
  await expect(import(/* @vite-ignore */ url)).rejects.toThrow();
  URL.revokeObjectURL(url);
});

test("the speech runtime served from the app's own origin is found and runs under the packaged policy", async () => {
  // oxlint-disable-next-line import/no-named-as-default-member -- runtimeUrl is the ?url string, not the module.
  const directory = runtimeUrl.slice(0, runtimeUrl.lastIndexOf("/") + 1);
  const shipped = await findShippedCaptionRuntime(browser, directory);
  expect(shipped).toBe(new URL(directory, window.location.href).href);
  const runtime = (await import(/* @vite-ignore */ `${shipped}transformers-amble.js`)) as {
    env?: { backends?: { onnx?: { wasm?: unknown } } };
    pipeline?: unknown;
  };
  expect(typeof runtime.pipeline).toBe("function");
  expect(runtime.env?.backends?.onnx?.wasm).toBeDefined();
});
