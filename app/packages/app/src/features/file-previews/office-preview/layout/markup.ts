import { LAYOUT_LIMITS } from "./package";
import { OfficeReadError } from "../model";
import { VIEWPORT_BRIDGE_SCRIPT } from "./viewport-bridge";
import { viewportBridgeHash } from "./viewport-hash.gen";
import { readViewport, type ViewportSnapshot } from "./viewport-state";

const banned = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "base",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "animate",
  "animatetransform",
  "animatemotion",
  "set",
]);
const urlAttributes = new Set([
  "href",
  "xlink:href",
  "src",
  "srcset",
  "action",
  "formaction",
  "poster",
]);
const dataImage = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,[a-z\d+/=\r\n]+$/i;
function allowedUrl(tag: string, name: string, value: string) {
  if (tag === "use" && ["href", "xlink:href"].includes(name)) return /^#[a-z\d_.:-]+$/i.test(value);
  const image =
    (tag === "img" && name === "src") || (tag === "image" && ["href", "xlink:href"].includes(name));
  if (image) return dataImage.test(value);
  return (
    ["audio", "video"].includes(tag) &&
    name === "src" &&
    /^data:(?:video\/(?:mp4|webm|ogg)|audio\/(?:mpeg|mp4|ogg|wav));base64,[a-z\d+/=\r\n]+$/i.test(
      value,
    )
  );
}

/** CSS is confined to the isolated document; the policy also denies every network request. */
export function offlineCss(css: string): string {
  return css
    .replace(/@import\b[^;]*(?:;|$)/gi, "")
    .replace(/url\(\s*(["']?)(.*?)\1\s*\)/gi, (whole: string, _quote: string, url: string) =>
      /^(?:#[a-z\d_.:-]+|data:(?:font\/|application\/(?:font|vnd\.ms-fontobject|octet-stream)|image\/(?:png|jpeg|gif|webp)))/i.test(
        url,
      )
        ? whole
        : "none",
    );
}

/** Work on detached output before any renderer nodes/styles enter the live document. */
export function sanitizeLayout(root: HTMLElement) {
  const nodes = [...root.querySelectorAll("*")];
  if (nodes.length > 100_000) throw new OfficeReadError("OFFICE_LIMIT");
  for (const node of nodes) {
    const tag = node.tagName.toLowerCase();
    if (banned.has(tag)) {
      node.remove();
      continue;
    }
    // HTML serializes style text verbatim. Escape '<' so CSS cannot create markup on reparse.
    if (tag === "style")
      node.textContent = offlineCss(node.textContent ?? "").replaceAll("<", "\\3c ");
    // Snapshot: removing attributes mutates the live NamedNodeMap while it is traversed.
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc" || name === "target" || name === "download")
        node.removeAttribute(attribute.name);
      else if (urlAttributes.has(name)) {
        if (!allowedUrl(tag, name, attribute.value)) node.removeAttribute(attribute.name);
      } else if (name === "autoplay") node.removeAttribute(attribute.name);
      else if (name === "style") node.setAttribute("style", offlineCss(attribute.value));
    }
  }
  if (
    root.querySelectorAll("section.docx").length > LAYOUT_LIMITS.pages ||
    root.querySelectorAll("img,image").length > LAYOUT_LIMITS.images
  )
    throw new OfficeReadError("OFFICE_LIMIT");
  const html = root.innerHTML;
  if (html.length > LAYOUT_LIMITS.html) throw new OfficeReadError("OFFICE_LIMIT");
  return html;
}

export const LAYOUT_CSP =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
export interface LayoutViewportConfiguration {
  sourceId: string;
  viewport: ViewportSnapshot;
}
export function viewportBridgeHtml(configuration: LayoutViewportConfiguration, width: number) {
  if (configuration.sourceId.length > 128 || !readViewport(configuration.viewport))
    throw new OfficeReadError("OFFICE_INVALID");
  const config = JSON.stringify({ ...configuration, width }).replaceAll("<", "\\u003c");
  return `<script type="application/json">${config}</script><script>${VIEWPORT_BRIDGE_SCRIPT}</script>`;
}
export function layoutHtml(
  body: string,
  scale: number,
  width: number,
  configuration?: LayoutViewportConfiguration,
): string {
  const boundedScale = Math.min(2, Math.max(0.1, scale));
  const boundedWidth = Math.min(4000, Math.max(200, width));
  const csp = configuration
    ? LAYOUT_CSP.replace("script-src 'none'", `script-src '${viewportBridgeHash}'`)
    : LAYOUT_CSP;
  const bridge = configuration ? viewportBridgeHtml(configuration, boundedWidth) : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>html,body{margin:0;background:#e9eaed}body{overflow:auto}.layout{width:${boundedWidth}px;zoom:${boundedScale}}.docx-wrapper{padding:16px!important;background:transparent!important}section.docx{box-shadow:0 1px 5px #0002!important}.slide{margin:16px;background:white}.slide>svg{display:block;width:100%;height:auto}a{pointer-events:none;color:inherit;text-decoration:inherit}img{object-fit:contain}</style></head><body><main class="layout">${body}</main>${bridge}</body></html>`;
}
