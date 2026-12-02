import { createInertPreviewTransport } from "./preview-inert";
import type { PreviewStyleTransport } from "./types";

export { createInertPreviewTransport } from "./preview-inert";

const NATIVE_REASON =
  "Live preview applies to a web or Electron preview surface. On this platform the controls export a change set instead.";

/**
 * Native/base entry. Web resolves `preview.web.ts`, which returns a DOM
 * transport when a document is reachable.
 */
export function createPreviewTransport(): PreviewStyleTransport {
  return createInertPreviewTransport(NATIVE_REASON);
}
