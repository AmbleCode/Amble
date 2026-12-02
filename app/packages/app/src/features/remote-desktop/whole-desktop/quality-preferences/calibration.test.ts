import { afterEach, expect, test, vi } from "vitest";
import {
  createDesktopQualityCalibration,
  DESKTOP_CALIBRATION_MS,
  initialDesktopQuality,
} from "./calibration";

const screen = { id: "screen", label: "4K display", width: 3840, height: 2160, refreshHz: 120 };
const quality = {
  maxBitrateKbps: 50_000,
  maxFrameRate: 120 as const,
  dynamic: false as const,
  videoPreferences: ["detail", "motion"] as const,
};
const peak = {
  videoPreference: "motion" as const,
  frameRate: 120,
  bitrateKbps: 50_000,
  resolution: null,
};
afterEach(() => vi.useRealTimers());

function fixture() {
  vi.useFakeTimers();
  let time = 0;
  let active = true;
  const connected = vi.fn();
  const finish = vi.fn();
  const calibration = createDesktopQualityCalibration({
    preference: peak,
    screen,
    nowMs: () => time,
    canMeasure: () => active,
    onConnected: connected,
    onFinish: finish,
  });
  return {
    calibration,
    connected,
    finish,
    at: (value: number) => {
      time = value;
    },
    hide: () => {
      active = false;
    },
  };
}

test("initial quality follows measured cadence and host ceiling without capping native pixels", () => {
  expect(
    initialDesktopQuality(screen, { ...quality, videoPreferences: ["detail", "motion"] }),
  ).toEqual(peak);
  expect(
    initialDesktopQuality(
      { ...screen, refreshHz: 75 },
      { ...quality, maxBitrateKbps: 12_000, videoPreferences: ["detail"] },
    ),
  ).toEqual({ ...peak, videoPreference: "detail", frameRate: 75, bitrateKbps: 12_000 });
  expect(
    initialDesktopQuality(
      { ...screen, refreshHz: 240 },
      { ...quality, videoPreferences: ["motion"] },
    )?.frameRate,
  ).toBe(120);
  expect(
    initialDesktopQuality(
      { ...screen, refreshHz: undefined },
      { ...quality, videoPreferences: undefined },
    )?.frameRate,
  ).toBe(60);
  expect(initialDesktopQuality(screen, undefined)).toBeNull();
  expect(initialDesktopQuality(undefined, { ...quality, videoPreferences: undefined })).toBeNull();
});

test("a capable or still desktop keeps the high profile and completes in fifteen live seconds", () => {
  const { calibration, connected, finish } = fixture();
  vi.advanceTimersByTime(30_000);
  expect(finish).not.toHaveBeenCalled();
  calibration.start();
  calibration.start();
  expect(connected).toHaveBeenCalledTimes(1);
  calibration.observe({
    measuredAtMs: 2_000,
    decodedFps: 120,
    meanDecodeMs: 2,
    packetLossPercent: 0,
  });
  calibration.observe({
    measuredAtMs: 4_000,
    decodedFps: 0,
    meanDecodeMs: 500,
    roundTripTimeMs: 300,
  });
  vi.advanceTimersByTime(DESKTOP_CALIBRATION_MS);
  expect(finish).toHaveBeenCalledExactlyOnceWith(peak, false);
});

test("sustained congestion selects bounded lower bitrate, FPS and aspect-preserving pixels once", () => {
  const { calibration, finish } = fixture();
  calibration.start();
  const bad = { packetLossPercent: 8, bitrateKbps: 8_000 };
  // Connection ramp-up is not evidence, however bad it looks.
  for (const measuredAtMs of [0, 2_000, 4_000]) calibration.observe({ measuredAtMs, ...bad });
  calibration.observe({ measuredAtMs: 6_000, ...bad });
  calibration.observe({ measuredAtMs: 8_000, ...bad });
  expect(finish).not.toHaveBeenCalled();
  calibration.observe({ measuredAtMs: 10_000, ...bad });
  expect(finish).toHaveBeenCalledExactlyOnceWith(
    { ...peak, frameRate: 60, bitrateKbps: 6_000, resolution: { width: 1920, height: 1080 } },
    true,
  );
  calibration.observe({ measuredAtMs: 12_000, ...bad });
  vi.advanceTimersByTime(DESKTOP_CALIBRATION_MS);
  expect(finish).toHaveBeenCalledTimes(1);
});

test("decoder pressure lowers decoding work without treating missing network evidence as congestion", () => {
  const { calibration, finish } = fixture();
  calibration.start();
  const bad = { decodedFps: 20, meanDecodeMs: 40 };
  calibration.observe({ measuredAtMs: 6_000, ...bad });
  calibration.observe({ measuredAtMs: 8_000, ...bad });
  calibration.observe({ measuredAtMs: 10_000, ...bad });
  expect(finish).toHaveBeenCalledExactlyOnceWith(
    { ...peak, frameRate: 17, resolution: { width: 1280, height: 720 } },
    true,
  );
});

test("a transient spike, unavailable sample and sampling gap cannot establish sustained pressure", () => {
  const { calibration, finish } = fixture();
  calibration.start();
  calibration.observe({ measuredAtMs: 5_000, packetLossPercent: 8 });
  calibration.observe({ measuredAtMs: 7_000, packetLossPercent: 8 });
  calibration.observe(null);
  calibration.observe({ measuredAtMs: 8_000, packetLossPercent: 8 });
  calibration.observe({ measuredAtMs: 10_000, packetLossPercent: 8 });
  calibration.observe({ measuredAtMs: 14_000, packetLossPercent: 8 });
  calibration.observe({ measuredAtMs: 15_000, packetLossPercent: 0 });
  vi.advanceTimersByTime(DESKTOP_CALIBRATION_MS);
  expect(finish).toHaveBeenCalledExactlyOnceWith(peak, false);
});

test("hidden, disconnected and disposed owners cannot spend a reconnect or finish late", () => {
  const { calibration, connected, finish, hide } = fixture();
  hide();
  calibration.start();
  expect(connected).not.toHaveBeenCalled();
  calibration.dispose();
  calibration.observe({ measuredAtMs: 6_000, packetLossPercent: 10 });
  vi.advanceTimersByTime(DESKTOP_CALIBRATION_MS);
  expect(finish).not.toHaveBeenCalled();
});

test("visibility loss between bad samples cancels consecutive pressure", () => {
  const { calibration, finish, hide } = fixture();
  calibration.start();
  calibration.observe({ measuredAtMs: 6_000, jitterMs: 100 });
  calibration.observe({ measuredAtMs: 8_000, jitterMs: 100 });
  hide();
  calibration.observe({ measuredAtMs: 10_000, jitterMs: 100 });
  vi.advanceTimersByTime(DESKTOP_CALIBRATION_MS);
  expect(finish).toHaveBeenCalledExactlyOnceWith(peak, false);
});

test("network pressure on a still screen keeps 60 fps and a usable bitrate", () => {
  vi.useFakeTimers();
  const finish = vi.fn();
  const calibration = createDesktopQualityCalibration({
    preference: { ...peak, frameRate: 60 },
    screen,
    nowMs: () => 0,
    canMeasure: () => true,
    onConnected: () => {},
    onFinish: finish,
  });
  calibration.start();
  for (const measuredAtMs of [6_000, 8_000, 10_000])
    calibration.observe({ measuredAtMs, jitterMs: 100, bitrateKbps: 200 });
  expect(finish).toHaveBeenCalledExactlyOnceWith(
    { ...peak, frameRate: 60, bitrateKbps: 4_000, resolution: { width: 1920, height: 1080 } },
    true,
  );
});
