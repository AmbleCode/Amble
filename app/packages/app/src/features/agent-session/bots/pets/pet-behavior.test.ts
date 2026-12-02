import { describe, expect, it } from "vitest";
import { pickPauseMs, pickRoamTarget, ROAM_SPEED_PX_PER_S, stepRoam } from "./pet-roam";
import { CODEX_STATE_ROWS, LEGACY_STATE_ROWS, roamWalkRow } from "./pet-sheet";
import {
  bubbleLine,
  clampPetScale,
  derivePetState,
  nextScaleFromWheel,
  PET_SCALE_MAX,
  PET_SCALE_MIN,
} from "./pet-state";

describe("derivePetState", () => {
  it("ranks failure, celebration, a clean finish, waiting, work, then rest", () => {
    expect(derivePetState({ error: true, celebrate: true, busy: true })).toBe("failed");
    expect(derivePetState({ celebrate: true, justCompleted: true })).toBe("jump");
    expect(derivePetState({ justCompleted: true, awaitingInput: true })).toBe("wave");
    expect(derivePetState({ awaitingInput: true, busy: true })).toBe("waiting");
    expect(derivePetState({ busy: true })).toBe("run");
    expect(derivePetState({})).toBe("idle");
  });
});

describe("pet size", () => {
  it("clamps to the limits and ignores garbage", () => {
    expect(clampPetScale(0)).toBe(PET_SCALE_MIN);
    expect(clampPetScale(99)).toBe(PET_SCALE_MAX);
    expect(clampPetScale(Number.NaN)).toBe(1);
  });
  it("grows on scroll up, shrinks on scroll down and stops at the limits", () => {
    expect(nextScaleFromWheel(1, -100)).toBeCloseTo(1.1);
    expect(nextScaleFromWheel(1, 100)).toBeCloseTo(0.9);
    expect(nextScaleFromWheel(PET_SCALE_MAX, -100)).toBe(PET_SCALE_MAX);
    expect(nextScaleFromWheel(PET_SCALE_MIN, 100)).toBe(PET_SCALE_MIN);
    expect(nextScaleFromWheel(1, 0)).toBe(1);
  });
});

describe("bubbleLine", () => {
  it("speaks only when something is happening", () => {
    expect(bubbleLine("idle", "")).toBeNull();
    expect(bubbleLine("run", "")).toEqual(expect.any(String));
    expect(bubbleLine("waiting", "")).toEqual(expect.any(String));
    expect(bubbleLine("failed", "")).toEqual(expect.any(String));
    expect(bubbleLine("wave", "")).toEqual(expect.any(String));
  });
  it("never repeats the line it is already showing", () => {
    for (let i = 0; i < 40; i += 1) {
      const first = bubbleLine("run", "")!;
      expect(bubbleLine("run", first)).not.toBe(first);
    }
  });
});

describe("roamWalkRow", () => {
  const codex = { columns: 8, rows: CODEX_STATE_ROWS };
  const legacy = { columns: 9, rows: LEGACY_STATE_ROWS };
  it("uses the directional rows without mirroring when the sheet has them", () => {
    expect(roamWalkRow(1, codex)).toEqual({ row: 1, mirror: false });
    expect(roamWalkRow(-1, codex)).toEqual({ row: 2, mirror: false });
  });
  it("mirrors the single running row for rightward travel on older sheets", () => {
    expect(roamWalkRow(1, legacy)).toEqual({ row: 2, mirror: true });
    expect(roamWalkRow(-1, legacy)).toEqual({ row: 2, mirror: false });
    expect(roamWalkRow(0, legacy)).toEqual({ row: 2, mirror: false });
  });
});

describe("the wander", () => {
  it("walks toward the target at a fixed speed and stops exactly on it", () => {
    const step = stepRoam(0, 1000, 1000);
    expect(step).toEqual({ x: ROAM_SPEED_PX_PER_S, direction: 1, arrived: false });
    expect(stepRoam(1000, 0, 1000).direction).toBe(-1);
    expect(stepRoam(10, 20, 60_000)).toEqual({ x: 20, direction: 0, arrived: true });
    expect(stepRoam(5, 5, 16)).toEqual({ x: 5, direction: 0, arrived: true });
  });
  it("never moves backwards for a negative frame time", () => {
    expect(stepRoam(10, 500, -50).x).toBe(10);
  });
  it("picks a target far enough to read as a walk, inside the window", () => {
    for (let i = 0; i < 100; i += 1) {
      const target = pickRoamTarget(300, 900);
      expect(target).toBeGreaterThanOrEqual(0);
      expect(target).toBeLessThanOrEqual(900);
      expect(Math.abs(target - 300)).toBeGreaterThanOrEqual(60);
    }
    expect(pickRoamTarget(40, 30)).toBe(30);
  });
  it("pauses between walks", () => {
    expect(pickPauseMs(() => 0)).toBe(2500);
    expect(pickPauseMs(() => 1)).toBe(6500);
  });
});
