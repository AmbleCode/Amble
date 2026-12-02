import type { StudioAssets, StudioBundleManifest } from "./contracts";
import { pdfRuntimeScriptHash } from "../../../app/src/file-pane/pdf-preview/runtime-policy";

// Expo splits routes into lazy chunks named after the route (`[agentId]-<hash>.js`,
// `[...rest]-<hash>.js`, `+not-found-<hash>.js`). Only that exact shape may carry `[`, `]` or `+`.
// scripts/studio-assets.mjs applies the same rule when the export is admitted at build time.
const routeChunkPath =
  /^_expo\/static\/js\/web\/(?:\+?[A-Za-z0-9_-]+|\[(?:\.\.\.)?[A-Za-z0-9_-]+\])-[a-f0-9]{32}\.js$/u;
export function isStudioAssetPath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 1024 &&
    (/^[A-Za-z0-9_./@()~ -]+$/u.test(value) || routeChunkPath.test(value)) &&
    !value.startsWith("/") &&
    !value.split("/").some((part) => part === "" || part === "." || part === "..")
  );
}
export function parseStudioBundleManifest(value: unknown): StudioBundleManifest {
  if (typeof value !== "object" || value === null) throw invalidBundle();
  const manifest = value as StudioBundleManifest;
  if (
    manifest.version !== 1 ||
    !isStudioAssetPath(manifest.bootstrap) ||
    !Array.isArray(manifest.scripts) ||
    !manifest.scripts.length ||
    manifest.scripts.length > 256 ||
    !manifest.scripts.every(isStudioAssetPath) ||
    !Array.isArray(manifest.styles) ||
    manifest.styles.length > 256 ||
    !manifest.styles.every(isStudioAssetPath)
  )
    throw invalidBundle();
  if (
    ![manifest.bootstrap, ...manifest.scripts].every((asset) => asset.endsWith(".js")) ||
    !manifest.styles.every((asset) => asset.endsWith(".css"))
  )
    throw invalidBundle();
  return {
    version: 1,
    bootstrap: manifest.bootstrap,
    scripts: [...manifest.scripts],
    styles: [...manifest.styles],
  };
}
function invalidBundle() {
  return Object.assign(new Error("Bundled Studio resources are invalid."), {
    code: "AMBLE_STUDIO_BUNDLE_INVALID",
  });
}
function escape(value: string): string {
  return value.replace(
    /[&<>"']/gu,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
}
function httpsOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.origin !== value)
    throw invalidBundle();
  return url.origin;
}
export function createStudioHtml(input: StudioAssets): string {
  const manifest = parseStudioBundleManifest(input.manifest);
  if (
    !/^[A-Za-z0-9_-]{16,128}$/u.test(input.sessionId) ||
    !/^[A-Za-z0-9_-]{16,128}$/u.test(input.nonce)
  )
    throw invalidBundle();
  if (!/^(?:'self' )?https:\/\/[A-Za-z0-9.*_-]+$/u.test(input.cspSource)) throw invalidBundle();
  const resource = (path: string) => {
    const result = input.resourceUri(path);
    const url = new URL(result);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
      throw invalidBundle();
    return result;
  };
  const origins = [...new Set(input.connectOrigins?.map(httpsOrigin) ?? [])];
  const resourceRoot = new URL(".", resource("index.html")).href.replace(/\/$/u, "");
  const exportStyles = input.exportHtml
    ? extractStudioExportStyles(input.exportHtml).replace(
        /(["'(])\/(assets|_expo|fonts)\//gu,
        (_match, quote: string, directory: string) => `${quote}${resourceRoot}/${directory}/`,
      )
    : "";
  const csp = [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    // The opaque PDF document inherits this policy; admit its exact generated
    // bundled runtime, preserving ordinary inline/eval/handler denial.
    `script-src 'nonce-${input.nonce}' ${input.cspSource} '${pdfRuntimeScriptHash}' 'wasm-unsafe-eval'`,
    "script-src-attr 'none'",
    // RN Web/Unistyles own runtime style attributes and stylesheets; no inline scripts.
    `style-src ${input.cspSource} 'unsafe-inline'`,
    `img-src ${input.cspSource} data: blob: https:`,
    `font-src ${input.cspSource} data:`,
    `connect-src ${input.cspSource} ${origins.join(" ")}`,
    `worker-src ${input.cspSource} blob:`,
    `media-src ${input.cspSource} blob:`,
    `frame-src ${input.cspSource} blob:`,
    "object-src 'none'",
  ].join("; ");
  const scripts = escape(JSON.stringify(manifest.scripts.map(resource)));
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${escape(csp)}"><title>Amble</title>${exportStyles ? `<style>${exportStyles}</style>` : ""}${manifest.styles.map((asset) => `<link rel="stylesheet" href="${escape(resource(asset))}">`).join("")}</head><body><div id="root"></div><div id="amble-studio-boot" hidden data-session-id="${escape(input.sessionId)}" data-resource-root="${escape(resourceRoot)}" data-scripts="${scripts}" data-nonce="${escape(input.nonce)}"></div><script nonce="${escape(input.nonce)}" src="${escape(resource(manifest.bootstrap))}"></script></body></html>`;
}

/** Preserve Expo reset and Amble font faces without retaining executable HTML. */
export function extractStudioExportStyles(html: string): string {
  if (html.length > 2 * 1024 * 1024) throw invalidBundle();
  const styles = Array.from(
    html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/giu),
    (match) => match[1],
  );
  if (styles.some((css) => /<|@import\b/iu.test(css))) throw invalidBundle();
  return styles.join("\n");
}
