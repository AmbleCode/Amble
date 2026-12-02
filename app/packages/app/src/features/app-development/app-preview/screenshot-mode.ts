/**
 * The native capture is asynchronous: the app asks for a capture, then the viewer
 * emits a `screenshot` workspace request. This records which tool asked, so the
 * request either attaches directly or opens the crop editor. A capture that never
 * arrives expires, so it cannot misroute a later capture started from native chrome.
 */

export type PreviewScreenshotMode = "attach" | "crop";

/** How long a requested mode waits for its capture event before it is dropped. */
export const SCREENSHOT_MODE_TIMEOUT_MS = 10_000;

let pending: PreviewScreenshotMode | null = null;
let expiry: ReturnType<typeof setTimeout> | null = null;

function clearExpiry(): void {
  if (expiry) {
    clearTimeout(expiry);
    expiry = null;
  }
}

export function requestPreviewScreenshot(mode: PreviewScreenshotMode): void {
  clearExpiry();
  pending = mode;
  expiry = setTimeout(() => {
    pending = null;
    expiry = null;
  }, SCREENSHOT_MODE_TIMEOUT_MS);
}

export function cancelPreviewScreenshot(): void {
  pending = null;
  clearExpiry();
}

export function consumePreviewScreenshotMode(): PreviewScreenshotMode {
  const mode = pending ?? "attach";
  cancelPreviewScreenshot();
  return mode;
}
