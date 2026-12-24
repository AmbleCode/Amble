import { createHash, randomBytes } from "node:crypto";
import { pdfRuntimeScriptHash } from "./pdf-runtime-digest.gen.js";
import { viewportBridgeHash } from "./layout-viewport-digest.gen.js";
import { designOverlayHash } from "./design-overlay-digest.gen.js";
import { addonWebFrameSources } from "../../plugin-inventory/addon-web/index.js";

/**
 * The renderer's nonce global. The app's plugin loader reads this to run a
 * trusted client bundle as an inline script. Installing a plugin is already an
 * explicit trust decision, so this keeps `script-src` strict (no unsafe-eval)
 * while allowing exactly the code the app chooses to execute.
 */
export const RENDERER_NONCE_GLOBAL = "__ambleCspNonce";

/** Hash only inline boot scripts in the packaged, host-owned export. */
export function rendererContentSecurityPolicy(html: string, nonce?: string): string {
  const hashes = new Set<string>();
  // The opaque PDF srcDoc inherits this policy. Admit only its build-bound local runtime.
  hashes.add(`'${pdfRuntimeScriptHash}'`);
  hashes.add(`'${viewportBridgeHash}'`);
  // Design previews are srcdoc frames too; admit only the add-on's fixed picker script.
  hashes.add(`'${designOverlayHash}'`);
  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    if (match[1]?.trim())
      hashes.add(`'sha256-${createHash("sha256").update(match[1]).digest("base64")}'`);
  }
  const nonceSource = nonce ? ` 'nonce-${nonce}'` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval'${nonceSource} ${[...hashes].join(" ")}`.trim(),
    "script-src-attr 'none'",
    // React Native Web owns runtime style elements and style attributes.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: http: data: blob:",
    "font-src 'self' https: data:",
    "media-src 'self' https: http: blob: data:",
    // Saved direct/relay computers, project services and provider choices are
    // user-configured. CSP restricts code loading, not these connection owners.
    "connect-src 'self' https: http: wss: ws:",
    "worker-src 'self' blob:",
    // Add-on interfaces run on their own origins; see plugin-inventory/addon-web.
    `frame-src 'self' https: http: blob: ${addonWebFrameSources("amble").join(" ")}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function injectAfterHead(html: string, markup: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    return `${html.slice(0, at)}\n${markup}${html.slice(at)}`;
  }
  return `${markup}\n${html}`;
}

export async function secureRendererResponse(response: Response): Promise<Response> {
  if (!response.headers.get("content-type")?.toLowerCase().includes("text/html")) return response;
  const nonce = randomBytes(18).toString("base64");
  const source = await response.text();
  const html = injectAfterHead(
    source,
    `<script>globalThis.${RENDERER_NONCE_GLOBAL}=${JSON.stringify(nonce)};</script>`,
  );
  const headers = new Headers(response.headers);
  headers.set("Content-Security-Policy", rendererContentSecurityPolicy(html, nonce));
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
}
