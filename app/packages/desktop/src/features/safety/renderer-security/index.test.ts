import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { rendererContentSecurityPolicy, secureRendererResponse } from "./index.js";
import { pdfRuntimeScriptHash } from "./pdf-runtime-digest.gen.js";
import { pdfRuntimeScriptText } from "../../../../../app/src/file-pane/pdf-preview/runtime-policy";
import { pdfRuntimeScriptHash as appPdfRuntimeScriptHash } from "../../../../../app/src/file-pane/pdf-preview/runtime-policy/digest.gen";
import { pdfViewerRuntime } from "../../../../../app/src/file-pane/pdf-preview/runtime.gen";
import { VIEWPORT_BRIDGE_SCRIPT } from "../../../../../app/src/features/file-previews/office-preview/layout/viewport-bridge";
import { viewportBridgeHash } from "./layout-viewport-digest.gen.js";
import { designOverlayHash } from "./design-overlay-digest.gen.js";
import { OVERLAY_RUNTIME_SOURCE } from "../../../../../../extensions/amble-design/client/comments/overlay-runtime";
import { viewportBridgeHash as appViewportBridgeHash } from "../../../../../app/src/features/file-previews/office-preview/layout/viewport-hash.gen";

test("document viewport policy permits only the exact fixed app bridge", () => {
  const expected = `sha256-${createHash("sha256").update(VIEWPORT_BRIDGE_SCRIPT).digest("base64")}`;
  expect(viewportBridgeHash).toBe(expected);
  expect(appViewportBridgeHash).toBe(expected);
  expect(rendererContentSecurityPolicy("<html></html>")).toContain(`'${expected}'`);
  const changed = `sha256-${createHash("sha256").update(`${VIEWPORT_BRIDGE_SCRIPT};parent.stolen=true`).digest("base64")}`;
  expect(rendererContentSecurityPolicy("<html></html>")).not.toContain(changed);
});

test("PDF policy metadata binds both consumers to the exact escaped renderer", () => {
  const expected = `sha256-${createHash("sha256")
    .update(pdfRuntimeScriptText(pdfViewerRuntime))
    .digest("base64")}`;
  expect(pdfRuntimeScriptHash).toBe(expected);
  expect(appPdfRuntimeScriptHash).toBe(expected);
  expect(rendererContentSecurityPolicy("<html></html>")).toContain(`'${expected}'`);
  expect(
    createHash("sha256")
      .update(pdfRuntimeScriptText(`${pdfViewerRuntime}\nmodified`))
      .digest("base64"),
  ).not.toBe(expected.slice("sha256-".length));
  expect(pdfRuntimeScriptText("a\r\n</ScRiPt>\u0000")).toBe("a\n<\\/script>\uFFFD");
});

test("packaged renderer permits its exact boot script and no inline handlers or eval", async () => {
  const script = "window.booted = true;";
  const html = `<html><script>${script}</script><script src="/app.js"></script></html>`;
  const response = await secureRendererResponse(
    new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }),
  );
  const policy = response.headers.get("Content-Security-Policy")!;
  expect(policy).toContain(`'sha256-${createHash("sha256").update(script).digest("base64")}'`);
  expect(policy.split(";").find((part) => part.trim().startsWith("script-src "))).not.toContain(
    "'unsafe-inline'",
  );
  expect(policy).not.toContain("'unsafe-eval'");
  expect(policy).toContain("script-src-attr 'none'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain("base-uri 'none'");
  const text = await response.text();
  const nonce = /globalThis\.__ambleCspNonce="([^"]+)"/u.exec(text)?.[1];
  expect(nonce).toBeTruthy();
  expect(policy).toContain(`'nonce-${nonce}'`);
  expect(text).toContain(`<script>${script}</script>`);
});

test("each renderer response receives a fresh nonce and its own policy", async () => {
  const html = "<html><head></head><body></body></html>";
  const first = await secureRendererResponse(
    new Response(html, { headers: { "Content-Type": "text/html" } }),
  );
  const second = await secureRendererResponse(
    new Response(html, { headers: { "Content-Type": "text/html" } }),
  );
  const firstNonce = /globalThis\.__ambleCspNonce="([^"]+)"/u.exec(await first.text())?.[1];
  const secondNonce = /globalThis\.__ambleCspNonce="([^"]+)"/u.exec(await second.text())?.[1];
  expect(firstNonce).toBeTruthy();
  expect(secondNonce).toBeTruthy();
  expect(firstNonce).not.toBe(secondNonce);
  expect(first.headers.get("Content-Security-Policy")).toContain(`'nonce-${firstNonce}'`);
  expect(first.headers.get("Content-Security-Policy")).not.toContain(`'nonce-${secondNonce}'`);
});

test("non-HTML assets retain their response and stylesheet/worker owners remain available", async () => {
  const response = new Response("body{}", { headers: { "Content-Type": "text/css" } });
  expect(await secureRendererResponse(response)).toBe(response);
  expect(rendererContentSecurityPolicy("<html></html>")).toContain("worker-src 'self' blob:");
});

test("Design preview policy admits exactly the add-on's fixed picker script", () => {
  const script = OVERLAY_RUNTIME_SOURCE.replace(/\r\n?/g, "\n");
  const expected = `sha256-${createHash("sha256").update(script).digest("base64")}`;
  expect(designOverlayHash).toBe(expected);
  const policy = rendererContentSecurityPolicy("<html></html>");
  expect(policy).toContain(`'${expected}'`);
  const changed = `sha256-${createHash("sha256").update(`${script};parent.stolen=true`).digest("base64")}`;
  expect(policy).not.toContain(changed);
});
