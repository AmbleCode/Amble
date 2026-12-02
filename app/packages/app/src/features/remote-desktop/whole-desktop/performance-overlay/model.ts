import type { StreamQualityMetrics } from "@/features/remote-desktop/remote-app";

const present = (value: number | undefined): value is number =>
  value !== undefined && Number.isFinite(value) && value >= 0;

/** Uses existing bounded samples; round trip is never described as input latency. */
export function compactDesktopPerformanceText(metrics: StreamQualityMetrics | null): string {
  if (!metrics) return "Performance data unavailable";
  const fields = [
    present(metrics.decodedFps) ? `${metrics.decodedFps} fps decode` : null,
    present(metrics.bitrateKbps) ? `${Number((metrics.bitrateKbps / 1000).toFixed(2))} Mbps` : null,
    present(metrics.roundTripTimeMs) ? `${metrics.roundTripTimeMs} ms round trip` : null,
    present(metrics.packetLossPercent) ? `${metrics.packetLossPercent}% loss` : null,
  ].filter(Boolean);
  return fields.length ? fields.join(" · ") : "Performance data unavailable";
}
