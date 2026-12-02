import { describe, expect, test } from "vitest";
import {
  ACTIVE_FRAME_INTERVAL_MS,
  delayBeforeNextCapture,
  frameIntervalForCapture,
  frameIntervalForUnchangedStreak,
  framesEqual,
  nextUnchangedStreak,
  RELAYED_CHANGED_FRAME_INTERVAL_MS,
  UNCHANGED_FRAME_INTERVALS_MS,
} from "./frame-cadence";

describe("preview frame cadence", () => {
  test("polls at the interactive rate until a frame is unchanged", () => {
    expect(frameIntervalForUnchangedStreak(0)).toBe(ACTIVE_FRAME_INTERVAL_MS);
    expect(frameIntervalForUnchangedStreak(-1)).toBe(ACTIVE_FRAME_INTERVAL_MS);
    expect(frameIntervalForUnchangedStreak(Number.NaN)).toBe(ACTIVE_FRAME_INTERVAL_MS);
  });

  test("caps changed content on relayed sessions only after the interaction window", () => {
    expect(frameIntervalForCapture({ interacting: true, unchangedStreak: 0, relayed: true })).toBe(
      ACTIVE_FRAME_INTERVAL_MS,
    );
    expect(frameIntervalForCapture({ interacting: false, unchangedStreak: 0, relayed: true })).toBe(
      RELAYED_CHANGED_FRAME_INTERVAL_MS,
    );
    expect(
      frameIntervalForCapture({ interacting: false, unchangedStreak: 0, relayed: false }),
    ).toBe(ACTIVE_FRAME_INTERVAL_MS);
    // Unchanged frames back off the same way on both transports.
    expect(frameIntervalForCapture({ interacting: false, unchangedStreak: 2, relayed: true })).toBe(
      frameIntervalForUnchangedStreak(2),
    );
    expect(
      frameIntervalForCapture({ interacting: false, unchangedStreak: 2, relayed: false }),
    ).toBe(frameIntervalForUnchangedStreak(2));
  });

  test("backs off as unchanged frames accumulate and caps at the idle rate", () => {
    expect(UNCHANGED_FRAME_INTERVALS_MS).toEqual([250, 500, 1_000, 2_000]);
    expect(frameIntervalForUnchangedStreak(1)).toBe(250);
    expect(frameIntervalForUnchangedStreak(2)).toBe(500);
    expect(frameIntervalForUnchangedStreak(3)).toBe(1_000);
    expect(frameIntervalForUnchangedStreak(4)).toBe(2_000);
    expect(frameIntervalForUnchangedStreak(50)).toBe(2_000);
  });

  test("counts the active interval from the capture start on direct sessions only", () => {
    const moving = { interacting: false, unchangedStreak: 0, relayed: false };
    expect(delayBeforeNextCapture({ ...moving, captureMs: 300 })).toBe(0);
    expect(delayBeforeNextCapture({ ...moving, captureMs: 20 })).toBe(
      ACTIVE_FRAME_INTERVAL_MS - 20,
    );
    // Relayed sessions keep both of their pauses in full.
    expect(delayBeforeNextCapture({ ...moving, relayed: true, captureMs: 300 })).toBe(
      RELAYED_CHANGED_FRAME_INTERVAL_MS,
    );
    expect(
      delayBeforeNextCapture({ ...moving, relayed: true, interacting: true, captureMs: 300 }),
    ).toBe(ACTIVE_FRAME_INTERVAL_MS);
    // The idle back-off is not shortened by a slow capture.
    expect(delayBeforeNextCapture({ ...moving, unchangedStreak: 1, captureMs: 300 })).toBe(250);
  });

  test("compares frames by content and length", () => {
    const first = new Uint8Array([1, 2, 3]);
    expect(framesEqual(first, first)).toBe(true);
    expect(framesEqual(first, new Uint8Array([1, 2, 3]))).toBe(true);
    expect(framesEqual(first, new Uint8Array([1, 2, 4]))).toBe(false);
    expect(framesEqual(first, new Uint8Array([1, 2]))).toBe(false);
  });

  test("counts unchanged frames only outside the interactive window", () => {
    const frame = new Uint8Array([1, 2, 3]);
    expect(
      nextUnchangedStreak({
        previousFrame: frame,
        nextFrame: frame,
        unchangedStreak: 2,
        interacting: true,
      }),
    ).toBe(0);
    expect(
      nextUnchangedStreak({
        previousFrame: frame,
        nextFrame: frame,
        unchangedStreak: 2,
        interacting: false,
      }),
    ).toBe(3);
    expect(
      nextUnchangedStreak({
        previousFrame: frame,
        nextFrame: new Uint8Array([1, 2, 4]),
        unchangedStreak: 2,
        interacting: false,
      }),
    ).toBe(0);
    expect(
      nextUnchangedStreak({
        previousFrame: null,
        nextFrame: frame,
        unchangedStreak: 2,
        interacting: false,
      }),
    ).toBe(0);
  });
});
