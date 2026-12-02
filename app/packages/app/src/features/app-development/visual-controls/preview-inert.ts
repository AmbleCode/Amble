import type { PreviewStyleTransport } from "./types";

/**
 * A transport that accepts every call and applies nothing, carrying the reason
 * the surface cannot preview live. Native and unsupported web sessions use this
 * so a change set stays exportable even when it cannot be shown in place.
 */
export function createInertPreviewTransport(reason: string): PreviewStyleTransport {
  return {
    available: false,
    reason,
    apply: () => {},
    clear: () => {},
  };
}
