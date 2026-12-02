import { expect, test } from "vitest";
import { createDesktopDiagnosticRecorder } from "./index";
import type { StreamQualityUpdate } from "@/features/remote-desktop/remote-app";

test("reports fixed measurements and bounded phases without retaining private fields", () => {
  let now = 100;
  const recorder = createDesktopDiagnosticRecorder(() => now);
  for (let index = 0; index < 30; index++) {
    now += 10;
    recorder.record("decoded-frame");
  }
  const quality = {
    availability: "measured",
    metrics: {
      measuredAtMs: 300,
      decodedFps: 59.942,
      width: 1920,
      height: 1080,
      route: "direct",
      codec: "h264",
      decoder: "hardware",
      address: "private-host",
      clipboard: "private-text",
      token: "private-token",
    },
  } as unknown as StreamQualityUpdate;
  const text = recorder.report({ quality, status: "live", protocol: "native" });
  const report = JSON.parse(text);
  expect(report.phases).toHaveLength(24);
  expect(report.phases[0]).toEqual({ phase: "decoded-frame", elapsedMs: 70 });
  expect(report.measurements).toMatchObject({ decodedFps: 59.94, sampleAgeMs: 100, stale: false });
  expect(text).not.toContain("private-");
  expect(report.measurements.clientDecoder).toBe("hardware");
});

test("keeps unknown and stale evidence truthful and rejects invalid numeric values", () => {
  let now = 20;
  const recorder = createDesktopDiagnosticRecorder(() => now);
  now = 20_020;
  const quality = {
    availability: "measured",
    metrics: {
      measuredAtMs: 20,
      decodedFps: Number.NaN,
      width: -1,
      height: Infinity,
      packetLossPercent: 101,
      roundTripTimeMs: 25,
    },
  } as StreamQualityUpdate;
  const report = JSON.parse(recorder.report({ quality, status: "ended", protocol: "native" }));
  expect(report.measurements).toEqual({
    availability: "measured",
    sampleAgeMs: 20_000,
    stale: true,
    roundTripTimeMs: 25,
  });
  const empty = JSON.parse(
    recorder.report({ quality: null, status: "connecting", protocol: null }),
  );
  expect(empty.measurements).toEqual({ availability: "unavailable" });
});

test("each viewer and report snapshot has an independent lifetime", () => {
  const first = createDesktopDiagnosticRecorder(() => 100);
  const second = createDesktopDiagnosticRecorder(() => 100);
  first.record("peer-failed");
  const input = { quality: null, status: "ended", protocol: null } as const;
  const snapshot = JSON.parse(first.report(input));
  snapshot.phases.push({ phase: "private-host" });
  expect(JSON.parse(first.report(input)).phases).toHaveLength(1);
  expect(JSON.parse(second.report(input)).phases).toHaveLength(0);
});
