import { describe, expect, it } from "vitest";
import type { SongLiveControlState } from "@getpaseo/protocol/song-live-browser";
import {
  computerPaneRailWidth,
  frameUnavailable,
  liveViewModel,
  nextFrameFailureCount,
  pointToPage,
  pollIntervalMs,
  reconnectDelayMs,
  TAKEOVER_PANE_WIDTH,
} from "./live-browser-model";

const base: SongLiveControlState = {
  botId: "b",
  holder: "bot",
  heldBy: null,
  request: null,
  resumeSnapshotRequired: false,
  recoveryRequired: false,
};

describe("live browser model", () => {
  it("polls cheaply when idle and never while streaming or offscreen", () => {
    expect(pollIntervalMs({ streaming: false, onscreen: true, focused: true })).toBe(2000);
    expect(pollIntervalMs({ streaming: false, onscreen: true, focused: false })).toBe(10000);
    expect(pollIntervalMs({ streaming: true, onscreen: true, focused: true })).toBeNull();
    expect(pollIntervalMs({ streaming: false, onscreen: false, focused: true })).toBeNull();
  });
  it("backs off and gives up after the schedule", () => {
    expect([0, 1, 4].map(reconnectDelayMs)).toEqual([500, 1000, 8000]);
    expect(reconnectDelayMs(5)).toBeNull();
  });
  it("streams and enables input only for the person holding control", () => {
    expect(liveViewModel(base, false, true)).toMatchObject({
      kind: "watching",
      action: "take",
      streaming: false,
    });
    const mine = { ...base, holder: "human" as const, heldBy: "me" };
    expect(liveViewModel(mine, true, true)).toMatchObject({
      action: "release",
      streaming: true,
      inputEnabled: true,
    });
    // Any Owner may hand back, but only the holder streams or types.
    expect(liveViewModel(mine, false, true)).toMatchObject({
      action: "release",
      streaming: false,
      inputEnabled: false,
    });
    // A passive channel holds the bot but never streams or sends input.
    expect(liveViewModel(mine, true, false)).toMatchObject({
      action: "release",
      streaming: false,
      inputEnabled: false,
    });
  });
  it("surfaces help, recovery and interruption", () => {
    const req = (status: "waiting" | "interrupted") => ({
      status,
      reason: "",
      requestedAt: 0,
      expiresAt: 1,
    });
    expect(liveViewModel({ ...base, request: req("waiting") }, false, true).kind).toBe("help");
    expect(liveViewModel({ ...base, request: req("interrupted") }, false, true).kind).toBe(
      "interrupted",
    );
    expect(liveViewModel({ ...base, recoveryRequired: true }, false, true)).toMatchObject({
      kind: "recovery",
      action: "check",
    });
  });
  it("maps contained-image presses to page coordinates and ignores letterbox", () => {
    const geo = { viewWidth: 400, viewHeight: 400, pageWidth: 800, pageHeight: 400 };
    expect(pointToPage({ ...geo, x: 200, y: 200 })).toEqual({ x: 400, y: 200 });
    expect(pointToPage({ ...geo, x: 200, y: 10 })).toBeNull();
    expect(pointToPage({ ...geo, viewWidth: 0, x: 1, y: 1 })).toBeNull();
  });
  it("says the screen is unavailable only after repeated failures with no frame", () => {
    const one = nextFrameFailureCount(0, false);
    expect(frameUnavailable(one, false)).toBe(false);
    expect(frameUnavailable(nextFrameFailureCount(one, false), false)).toBe(true);
    expect(frameUnavailable(5, true)).toBe(false);
    expect(nextFrameFailureCount(5, true)).toBe(0);
  });
  it("uses the shared sidebar width until the person takes control", () => {
    expect(computerPaneRailWidth(false)).toBeUndefined();
    expect(computerPaneRailWidth(true)).toBe(TAKEOVER_PANE_WIDTH);
  });
});
