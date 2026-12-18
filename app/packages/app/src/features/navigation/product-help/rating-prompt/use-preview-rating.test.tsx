// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const record = vi.hoisted(() => ({ success: vi.fn(), failure: vi.fn() }));
vi.mock("./record", () => ({
  recordPreviewSuccessForRating: record.success,
  recordPreviewFailureForRating: record.failure,
}));

import { usePreviewRating, type PreviewRatingOutcome } from "./use-preview-rating";

function preview(first: PreviewRatingOutcome) {
  return renderHook((outcome: PreviewRatingOutcome) => usePreviewRating(outcome), {
    initialProps: first,
  });
}

beforeEach(() => {
  record.success.mockReset();
  record.failure.mockReset();
});

describe("preview rating trigger", () => {
  test("counts only after the person leaves a live preview", () => {
    const view = preview("pending");
    view.rerender("live");
    expect(record.success).not.toHaveBeenCalled();
    view.rerender("closed");
    view.unmount();
    expect(record.success).toHaveBeenCalledTimes(1);
  });

  test("counts leaving the screen while live", () => {
    preview("live").unmount();
    expect(record.success).toHaveBeenCalledTimes(1);
  });

  test("does not count a preview that failed", () => {
    const view = preview("live");
    view.rerender("failed");
    view.rerender("closed");
    view.unmount();
    expect(record.success).not.toHaveBeenCalled();
    expect(record.failure).toHaveBeenCalledTimes(1);
  });

  test("does not count leaving while reconnecting, but counts a recovered preview", () => {
    const interrupted = preview("live");
    interrupted.rerender("pending");
    interrupted.unmount();
    expect(record.success).not.toHaveBeenCalled();

    const recovered = preview("live");
    recovered.rerender("pending");
    recovered.rerender("live");
    recovered.unmount();
    expect(record.success).toHaveBeenCalledTimes(1);
  });

  test("never counts a preview that was not live", () => {
    const view = preview("pending");
    view.rerender("closed");
    view.unmount();
    expect(record.success).not.toHaveBeenCalled();
  });
});
