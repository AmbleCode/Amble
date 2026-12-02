import { expect, test } from "vitest";
import { rewriteStudioJavaScriptAssetRoots } from "./asset-rewrite";

test("archive workers and their WASM resolve under the packaged resource root", () => {
  const source = `[
    new URL("/archive-preview/decoder.js", location.href).href,
    new URL('/archive-preview/libarchive.wasm', location.href).href
  ]`;
  const rewritten = rewriteStudioJavaScriptAssetRoots(source);
  const result = new Function("globalThis", "location", `return ${rewritten}`)(
    { __AMBLE_STUDIO_RESOURCE_ROOT__: "https://resources.example/extension/dist/studio" },
    { href: "https://webview.example/index.html" },
  );
  expect(result).toEqual([
    "https://resources.example/extension/dist/studio/archive-preview/decoder.js",
    "https://resources.example/extension/dist/studio/archive-preview/libarchive.wasm",
  ]);
});

test("unrelated archive routes and foreign URLs retain their existing owners", () => {
  for (const source of [
    '"/archive-preview/other-worker.js"',
    '"/archive-preview/native-decoder.html"',
    '"/archive-preview/decoder.js.map"',
    '"/archive-preview/../decoder.js"',
    '"https://foreign.example/archive-preview/decoder.js"',
  ])
    expect(rewriteStudioJavaScriptAssetRoots(source)).toBe(source);
});
