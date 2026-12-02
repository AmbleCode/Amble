import type { StreamDesktopScreen } from "@getpaseo/protocol/whole-desktop";
import type { StreamQualityMetrics } from "@/features/remote-desktop/remote-app";
import type { DesktopQualityCapability, DesktopQualityPreference } from "./model";

export const DESKTOP_CALIBRATION_MS = 15_000;
/** A new connection is still raising its bitrate and filling its buffers. */
const WARMUP_MS = 5_000;
const SUSTAINED_SAMPLES = 3;
const NETWORK_BITRATE_FLOOR_KBPS = 4_000;

/** Native pixels, measured monitor cadence and the host's high bitrate ceiling. */
export function initialDesktopQuality(
  screen: StreamDesktopScreen | undefined,
  quality: DesktopQualityCapability | undefined,
): DesktopQualityPreference | null {
  if (!screen || quality?.maxFrameRate !== 120) return null;
  return {
    videoPreference: quality.videoPreferences?.includes("motion") ? "motion" : "detail",
    frameRate: Math.max(15, Math.min(120, Math.round(screen.refreshHz ?? 60))),
    bitrateKbps: Math.min(50_000, quality.maxBitrateKbps),
    resolution: null,
  };
}

interface Pressure {
  network: boolean;
  decode: boolean;
}

function pressure(metrics: StreamQualityMetrics, fps: number): Pressure {
  return {
    network:
      (metrics.packetLossPercent ?? 0) >= 3 ||
      (metrics.jitterMs ?? 0) >= 40 ||
      (metrics.jitterBufferDelayMs ?? 0) >= 100,
    // Still screens and cold cumulative decode averages are not workload evidence.
    decode: (metrics.decodedFps ?? 0) >= 10 && (metrics.meanDecodeMs ?? 0) > 800 / fps,
  };
}

function stableQuality(
  peak: DesktopQualityPreference,
  screen: StreamDesktopScreen,
  metrics: StreamQualityMetrics,
  sustained: Pressure,
): DesktopQualityPreference {
  const fps = peak.frameRate ?? 60;
  const decodeFps = sustained.decode ? Math.floor(700 / (metrics.meanDecodeMs ?? 1)) : fps;
  // Every frame withheld adds delay, so only a slow decoder goes below 60 fps.
  const cadence = sustained.decode && fps <= 60 ? 30 : 60;
  const frameRate = Math.max(15, Math.min(fps, cadence, decodeFps));
  const bitrate = peak.bitrateKbps ?? 50_000;
  // A still screen sends little, so measured throughput alone is not capacity.
  const bitrateKbps = sustained.network
    ? Math.max(
        Math.min(bitrate, NETWORK_BITRATE_FLOOR_KBPS),
        Math.floor(Math.min(bitrate / 2, 8_000, (metrics.bitrateKbps ?? 8_000) * 0.75)),
      )
    : bitrate;
  const reducePixels = sustained.decode || (sustained.network && bitrateKbps < 8_000);
  const maxWidth = (metrics.meanDecodeMs ?? 0) > 33 ? 1280 : 1920;
  const maxHeight = maxWidth === 1280 ? 720 : 1080;
  const scale = reducePixels ? Math.min(1, maxWidth / screen.width, maxHeight / screen.height) : 1;
  return {
    ...peak,
    frameRate,
    bitrateKbps,
    resolution:
      scale < 1
        ? {
            width: Math.max(320, Math.floor(screen.width * scale)),
            height: Math.max(200, Math.floor(screen.height * scale)),
          }
        : null,
  };
}

/**
 * One short observation of real work after the connection settles. At most one
 * quality-driven reconnect. `onFinish`'s second argument marks a fallback.
 */
export function createDesktopQualityCalibration(input: {
  preference: DesktopQualityPreference;
  screen: StreamDesktopScreen;
  canMeasure(): boolean;
  onConnected(): void;
  onFinish(preference: DesktopQualityPreference, reconnect: boolean): void;
  nowMs?: () => number;
}) {
  const now = input.nowMs ?? Date.now;
  let startedAt: number | null = null;
  let previousAt: number | null = null;
  let streak = { network: 0, decode: 0 };
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const dispose = () => {
    disposed = true;
    clearTimeout(timer);
  };
  const finish = (preference: DesktopQualityPreference, reconnect: boolean) => {
    if (disposed) return;
    dispose();
    input.onFinish(preference, reconnect);
  };
  return {
    preference: input.preference,
    start() {
      if (disposed || startedAt !== null || !input.canMeasure()) return;
      startedAt = now();
      // Checkpoint only a connected, decoded stream; subsequent opens never retune.
      input.onConnected();
      timer = setTimeout(() => finish(input.preference, false), DESKTOP_CALIBRATION_MS);
    },
    observe(metrics: StreamQualityMetrics | null) {
      if (disposed || startedAt === null) return;
      if (!input.canMeasure() || !metrics) {
        previousAt = null;
        streak = { network: 0, decode: 0 };
        return;
      }
      const at = metrics.measuredAtMs;
      if (at < startedAt + WARMUP_MS || at > startedAt + DESKTOP_CALIBRATION_MS) return;
      const current = pressure(metrics, input.preference.frameRate ?? 60);
      const consecutive =
        previousAt !== null && at - previousAt >= 1_000 && at - previousAt <= 3_000;
      const extend = (bad: boolean, count: number) => {
        if (!bad) return 0;
        return consecutive ? count + 1 : 1;
      };
      streak = {
        network: extend(current.network, streak.network),
        decode: extend(current.decode, streak.decode),
      };
      const sustained = {
        network: streak.network >= SUSTAINED_SAMPLES,
        decode: streak.decode >= SUSTAINED_SAMPLES,
      };
      previousAt = at;
      if (sustained.network || sustained.decode)
        finish(stableQuality(input.preference, input.screen, metrics, sustained), true);
    },
    dispose,
  };
}

export type DesktopQualityCalibration = ReturnType<typeof createDesktopQualityCalibration>;

// Only one new same-host view may calibrate at a time. These are local leases,
// never persisted authority; each session releases its lease during teardown.
const calibrationOwners = new Map<string, object>();
export function claimDesktopCalibration(hostId: string): (() => void) | null {
  if (calibrationOwners.has(hostId)) return null;
  const token = {};
  calibrationOwners.set(hostId, token);
  return () => {
    if (calibrationOwners.get(hostId) === token) calibrationOwners.delete(hostId);
  };
}
