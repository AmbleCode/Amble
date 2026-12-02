import type { StreamQualityUpdate } from "@/features/remote-desktop/remote-app";

const PHASES = [
  "session-opened",
  "signal-received",
  "signal-applied",
  "signal-failed",
  "peer-connected",
  "peer-disconnected",
  "peer-failed",
  "peer-grace-expired",
  "playback-recovering",
  "playback-recovered",
  "playback-exhausted",
  "track-received",
  "track-empty",
  "play-resolved",
  "play-rejected",
  "video-error",
  "decoded-frame",
  "playback-timeout",
  "host-ended",
  "viewer-failed",
] as const;

export type DesktopDiagnosticPhase = (typeof PHASES)[number];
interface PhaseSample {
  phase: DesktopDiagnosticPhase;
  elapsedMs: number;
}

export interface DesktopDiagnosticRecorder {
  record(phase: DesktopDiagnosticPhase): void;
  report(input: {
    quality: StreamQualityUpdate | null;
    status: "connecting" | "live" | "reconnecting" | "ended";
    protocol: "native" | "rdp" | "vnc" | null;
  }): string;
}

const NUMBERS = {
  decodedFps: 1000,
  displayedFps: 1000,
  bitrateKbps: 1_000_000,
  packetLossPercent: 100,
  jitterMs: 60_000,
  width: 16_384,
  height: 16_384,
  decodedFrames: Number.MAX_SAFE_INTEGER,
  displayedFrames: Number.MAX_SAFE_INTEGER,
  meanDecodeMs: 10_000,
  jitterBufferDelayMs: 10_000,
  roundTripTimeMs: 60_000,
} as const;

function metricsSnapshot(quality: StreamQualityUpdate | null): Record<string, unknown> {
  if (quality?.availability !== "measured" || !quality.metrics) return {};
  const metrics = quality.metrics;
  const result: Record<string, unknown> = {};
  for (const [name, maximum] of Object.entries(NUMBERS)) {
    const value = metrics[name as keyof typeof NUMBERS];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= maximum)
      result[name] = Math.round(value * 100) / 100;
  }
  if (metrics.route === "direct" || metrics.route === "relay") result.route = metrics.route;
  if (["h264", "h265", "vp8", "vp9", "av1"].includes(metrics.codec ?? ""))
    result.codec = metrics.codec;
  if (metrics.decoder === "hardware" || metrics.decoder === "software")
    result.clientDecoder = metrics.decoder;
  return result;
}

/** Each viewer owns its bounded history. Raw host data and content are never retained. */
export function createDesktopDiagnosticRecorder(
  now: () => number = Date.now,
): DesktopDiagnosticRecorder {
  const startedAt = now();
  const phases: PhaseSample[] = [];
  return {
    record: (phase) => {
      if (!PHASES.includes(phase)) return;
      const elapsed = now() - startedAt;
      if (!Number.isFinite(elapsed) || elapsed < 0) return;
      phases.push({ phase, elapsedMs: Math.min(86_400_000, Math.round(elapsed)) });
      if (phases.length > 24) phases.shift();
    },
    report: ({ quality, status, protocol }) => {
      const age = quality?.metrics ? now() - quality.metrics.measuredAtMs : undefined;
      const sampleAgeMs =
        typeof age === "number" && Number.isFinite(age) && age >= 0
          ? Math.min(86_400_000, Math.round(age))
          : undefined;
      return JSON.stringify(
        {
          kind: "amble-desktop-connection",
          version: 1,
          status: ["connecting", "live", "reconnecting", "ended"].includes(status)
            ? status
            : "ended",
          protocol: ["native", "rdp", "vnc"].includes(protocol ?? "") ? protocol : null,
          measurements: {
            availability: quality?.availability === "measured" ? "measured" : "unavailable",
            ...(sampleAgeMs === undefined ? {} : { sampleAgeMs, stale: sampleAgeMs > 10_000 }),
            ...metricsSnapshot(quality),
          },
          phases: phases.map((sample) => ({ phase: sample.phase, elapsedMs: sample.elapsedMs })),
          timing: "Client measurements; round trip is not end-to-end input or frame latency.",
        },
        null,
        2,
      );
    },
  };
}
