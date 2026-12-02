/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalVideoViewer } from "./viewer.web";

let pauseSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // jsdom does not implement media playback; the viewer only needs pause to be callable.
  pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  pauseSpy.mockRestore();
  vi.restoreAllMocks();
});

describe("LocalVideoViewer", () => {
  it("uses iPhone video fullscreen when the element fullscreen API is unavailable", () => {
    const { getByLabelText, getByTestId } = render(
      <LocalVideoViewer uri="blob:video" label="Demo clip" />,
    );
    const video = getByLabelText("Demo clip");
    const enter = vi.fn();
    const exit = vi.fn();
    Object.assign(video, { webkitEnterFullscreen: enter, webkitExitFullscreen: exit });
    fireEvent.click(getByTestId("local-video-controls-fullscreen"));
    expect(enter).toHaveBeenCalledOnce();
    Object.assign(video, { webkitDisplayingFullscreen: true });
    fireEvent.click(getByTestId("local-video-controls-fullscreen"));
    expect(exit).toHaveBeenCalledOnce();
  });
  it("retains standard desktop fullscreen without using the iPhone fallback", () => {
    const { getByLabelText, getByTestId } = render(
      <LocalVideoViewer uri="blob:video" label="Demo clip" />,
    );
    const video = getByLabelText("Demo clip");
    const enter = vi.fn();
    const request = vi.fn(async () => {});
    Object.assign(video, { webkitEnterFullscreen: enter });
    Object.assign(video.parentElement!, { requestFullscreen: request });
    fireEvent.click(getByTestId("local-video-controls-fullscreen"));
    expect(request).toHaveBeenCalledOnce();
    expect(enter).not.toHaveBeenCalled();
  });
  it("preserves the next video source when a retained viewer changes selection", () => {
    const { getByLabelText, rerender } = render(
      <LocalVideoViewer uri="blob:first" label="Demo clip" />,
    );
    rerender(<LocalVideoViewer uri="blob:next" label="Demo clip" />);
    expect(getByLabelText("Demo clip").getAttribute("src")).toBe("blob:next");
  });
  it("shows recovery in the viewport and retires controls when decoding fails", () => {
    const { getByLabelText, getByRole, queryByTestId } = render(
      <LocalVideoViewer uri="blob:video" label="Demo clip" />,
    );
    fireEvent.error(getByLabelText("Demo clip"));
    expect(getByRole("alert").textContent).toContain("VIDEO_PLAYBACK_FAILED");
    expect(queryByTestId("local-video-controls-play")).toBeNull();
  });
  it("stops playback when the viewer unmounts", () => {
    const { unmount } = render(<LocalVideoViewer uri="blob:video" label="Demo clip" />);
    unmount();

    expect(pauseSpy).toHaveBeenCalled();
  });

  it("renders the explicit control bar with the video element", () => {
    const { getByTestId } = render(<LocalVideoViewer uri="blob:video" label="Demo clip" />);

    expect(getByTestId("local-video-viewer")).toBeTruthy();
    expect(getByTestId("local-video-controls-play")).toBeTruthy();
    expect(getByTestId("local-video-controls-fullscreen")).toBeTruthy();
  });
});
