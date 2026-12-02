import { Buffer } from "buffer";
import { OFFICE_LIMITS, OfficeReadError } from "../model";
import { LAYOUT_CSP, type LayoutViewportConfiguration } from "./markup";
import { viewportBridgeHash } from "./viewport-hash.gen";
import { readViewport } from "./viewport-state";
import { officeLayoutRuntime, officeLayoutRuntimeHash } from "./runtime.gen";

export function nativeLayoutDocument(
  bytes: Uint8Array,
  format: string,
  slide: number,
  zoom: number | null,
  sourceId: string,
  configuration?: LayoutViewportConfiguration,
): string {
  if (bytes.length > OFFICE_LIMITS.compressedBytes) throw new OfficeReadError("OFFICE_LIMIT");
  if (!["DOCX", "PPTX", "ODT", "ODP", "RTF", "DOC", "PPT"].includes(format))
    throw new OfficeReadError("OFFICE_UNSUPPORTED");
  if (
    sourceId.length > 128 ||
    (configuration &&
      (configuration.sourceId !== sourceId || !readViewport(configuration.viewport)))
  )
    throw new OfficeReadError("OFFICE_INVALID");
  const config = JSON.stringify({
    bytes: Buffer.from(bytes).toString("base64"),
    format,
    slide,
    zoom,
    sourceId,
    viewport: configuration?.viewport,
  }).replaceAll("<", "\\u003c");
  const csp = LAYOUT_CSP.replace(
    "script-src 'none'",
    `script-src '${officeLayoutRuntimeHash}' '${viewportBridgeHash}'`,
  );
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${csp}"></head><body><script id="layout-config" type="application/json">${config}</script><script>${officeLayoutRuntime}</script></body></html>`;
}
export const allowLocalLayoutDocument = ({ url }: { url: string }) => url === "about:blank";
