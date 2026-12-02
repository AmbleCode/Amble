/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatPlaybackTime, VideoControlBar } from "./controls";

afterEach(cleanup);

function renderBar(overrides: Partial<React.ComponentProps<typeof VideoControlBar>> = {}) {
  const props: React.ComponentProps<typeof VideoControlBar> = {
    playing: false,
    muted: false,
    volume: 0.5,
    currentTime: 65,
    duration: 125,
    onTogglePlay: vi.fn(),
    onToggleMute: vi.fn(),
    onVolumeChange: vi.fn(),
    onFullscreen: vi.fn(),
    ...overrides,
  };
  return { ...render(<VideoControlBar {...props} />), props };
}

describe("formatPlaybackTime", () => {
  it("formats minutes and seconds with zero padding", () => {
    expect(formatPlaybackTime(0)).toBe("0:00");
    expect(formatPlaybackTime(9)).toBe("0:09");
    expect(formatPlaybackTime(65)).toBe("1:05");
    expect(formatPlaybackTime(3661)).toBe("1:01:01");
  });

  it("treats unknown or negative durations as zero", () => {
    expect(formatPlaybackTime(Number.NaN)).toBe("0:00");
    expect(formatPlaybackTime(-4)).toBe("0:00");
  });
});

describe("VideoControlBar", () => {
  it("seeks to the requested position and disables seeking before metadata arrives", () => {
    const { props, rerender } = renderBar({ onSeek: vi.fn() });
    fireEvent.change(screen.getByTestId("local-video-controls-seek"), { target: { value: "90" } });
    expect(props.onSeek).toHaveBeenCalledWith(90);
    rerender(<VideoControlBar {...props} duration={0} />);
    expect((screen.getByTestId("local-video-controls-seek") as HTMLInputElement).disabled).toBe(
      true,
    );
  });
  it("shows elapsed and duration and toggles play and mute", () => {
    const { props } = renderBar();

    expect(screen.getByTestId("local-video-controls-time").textContent).toBe("1:05 / 2:05");

    fireEvent.click(screen.getByTestId("local-video-controls-play"));
    fireEvent.click(screen.getByTestId("local-video-controls-mute"));

    expect(props.onTogglePlay).toHaveBeenCalledTimes(1);
    expect(props.onToggleMute).toHaveBeenCalledTimes(1);
  });

  it("reports volume changes from the range input", () => {
    const { props } = renderBar();

    fireEvent.change(screen.getByTestId("local-video-controls-volume"), {
      target: { value: "0.25" },
    });

    expect(props.onVolumeChange).toHaveBeenCalledWith(0.25);
  });

  it("requests fullscreen from the fullscreen control", () => {
    const { props } = renderBar();

    fireEvent.click(screen.getByTestId("local-video-controls-fullscreen"));

    expect(props.onFullscreen).toHaveBeenCalledTimes(1);
  });
});
