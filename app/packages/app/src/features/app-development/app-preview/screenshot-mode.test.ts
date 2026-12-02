import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelPreviewScreenshot,
  consumePreviewScreenshotMode,
  requestPreviewScreenshot,
  SCREENSHOT_MODE_TIMEOUT_MS,
} from "./screenshot-mode";

describe("preview screenshot mode", () => {
  beforeEach(() => cancelPreviewScreenshot());
  afterEach(() => vi.useRealTimers());
  it("defaults to attach when nothing was requested", () => {
    expect(consumePreviewScreenshotMode()).toBe("attach");
  });
  it("returns the requested mode exactly once", () => {
    requestPreviewScreenshot("crop");
    expect(consumePreviewScreenshotMode()).toBe("crop");
    expect(consumePreviewScreenshotMode()).toBe("attach");
  });
  it("drops a pending request when cancelled", () => {
    requestPreviewScreenshot("crop");
    cancelPreviewScreenshot();
    expect(consumePreviewScreenshotMode()).toBe("attach");
  });
  it("expires a request whose capture never arrives", () => {
    vi.useFakeTimers();
    requestPreviewScreenshot("crop");
    vi.advanceTimersByTime(SCREENSHOT_MODE_TIMEOUT_MS + 1);
    expect(consumePreviewScreenshotMode()).toBe("attach");
  });
});
