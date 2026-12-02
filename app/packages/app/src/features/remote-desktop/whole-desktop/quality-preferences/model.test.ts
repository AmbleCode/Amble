import { expect, test } from "vitest";
import {
  DEFAULT_DESKTOP_QUALITY,
  automaticDesktopFrameRate,
  desktopQualityRequest,
  desktopFrameRateOptions,
} from "./model";

test("monitor-matched and calibrated FPS ceilings remain visible beside manual presets", () => {
  expect(desktopFrameRateOptions(75)).toEqual([null, 30, 60, 75, 120]);
  expect(desktopFrameRateOptions(17)).toEqual([null, 17, 30, 60, 120]);
  expect(desktopFrameRateOptions(60)).toEqual([null, 30, 60, 120]);
});

const preference = {
  videoPreference: "motion" as const,
  frameRate: 120,
  bitrateKbps: 8_000,
  resolution: { width: 1920, height: 1080 },
};
test("old hosts omit quality fields without discarding explicit saved choices", () => {
  expect(desktopQualityRequest(preference, undefined)).toEqual({});
  expect(preference.frameRate).toBe(120);
});

test("saved bitrate respects a weaker advertised ceiling without changing the saved default", () => {
  expect(
    desktopQualityRequest(preference, { maxBitrateKbps: 5_000, dynamic: false }),
  ).toHaveProperty("maxBitrateKbps", 5_000);
  expect(preference.bitrateKbps).toBe(8_000);
});
test("preference and frame rate are independently capability gated", () => {
  expect(desktopQualityRequest(preference, { maxBitrateKbps: 50_000, dynamic: false })).toEqual({
    maxBitrateKbps: 8_000,
    maxWidth: 1920,
    maxHeight: 1080,
  });
  expect(
    desktopQualityRequest(preference, {
      maxBitrateKbps: 50_000,
      maxFrameRate: 120,
      videoPreferences: ["detail"],
      dynamic: false,
    }),
  ).toEqual({ maxFrameRate: 120, maxBitrateKbps: 8_000, maxWidth: 1920, maxHeight: 1080 });
});
test("motion keeps explicit limits and automatic cadence follows supported preference", () => {
  expect(
    desktopQualityRequest(preference, {
      maxBitrateKbps: 50_000,
      maxFrameRate: 120,
      videoPreferences: ["detail", "motion"],
      dynamic: false,
    }),
  ).toEqual({
    videoPreference: "motion",
    maxFrameRate: 120,
    maxBitrateKbps: 8_000,
    maxWidth: 1920,
    maxHeight: 1080,
  });
  expect(
    automaticDesktopFrameRate({ ...DEFAULT_DESKTOP_QUALITY, videoPreference: "motion" }, true),
  ).toBe(60);
  expect(
    automaticDesktopFrameRate({ ...DEFAULT_DESKTOP_QUALITY, videoPreference: "motion" }, false),
  ).toBe(30);
  expect(automaticDesktopFrameRate(DEFAULT_DESKTOP_QUALITY, true)).toBe(30);
});
