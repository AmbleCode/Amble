import type {
  RemoteInboundAudioStats,
  RemoteInboundVideoStats,
  RemoteStatsRoute,
  RemoteVideoCodec,
  RemoteVideoEngineKind,
} from "./signals";

/** What the audio stream is doing, when the engine reports it. Never the host's device. */
export interface StreamAudioMetrics {
  codec?: "opus" | "other";
  bitrateKbps?: number;
  packetLossPercent?: number;
}

/** Viewer-only measurements. No ICE addresses, candidate pairs, or SDP cross this boundary. */
export interface StreamQualityMetrics {
  measuredAtMs: number;
  /** Measured decode rate. Informational: a still screen decodes few frames. */
  decodedFps?: number;
  /** Measured rate at which frames reach the compositor, when reported. */
  displayedFps?: number;
  bitrateKbps?: number;
  packetLossPercent?: number;
  jitterMs?: number;
  width?: number;
  height?: number;
  /** Cumulative frames decoded on this inbound stream. */
  decodedFrames?: number;
  /** Cumulative frames handed to the compositor, when the engine reports it. */
  displayedFrames?: number;
  /** Mean decoder time per frame over the sampling interval. */
  meanDecodeMs?: number;
  /** Mean time a frame waited in the jitter buffer before decode. */
  jitterBufferDelayMs?: number;
  roundTripTimeMs?: number;
  /** Direct LAN/host path or a relayed TURN path. Never the addresses themselves. */
  route?: RemoteStatsRoute;
  codec?: RemoteVideoCodec;
  /** How this client decodes. Not the host's encoder. */
  decoder?: RemoteVideoEngineKind;
  /** Only present when the peer actually reports its own encoder. */
  encoder?: RemoteVideoEngineKind;
  audio?: StreamAudioMetrics;
  /** Mean encode time per frame, as the host reports it. Not a delay the viewer measured. */
  hostEncodeMs?: number;
  /** Frames per second the host encoder produced, as the host reports it. */
  hostFps?: number;
  /** Why the host encoder is holding quality back, when it says. */
  hostLimited?: "none" | "cpu" | "bandwidth" | "other";
}

/**
 * Every warning needs evidence the product can point at. A low frame rate on
 * its own is not one: a still screen legitimately decodes almost no frames, and
 * moving bytes do not prove the source is animating.
 */
export type StreamQualityWarning =
  | "packet-loss"
  | "high-jitter"
  | "high-latency"
  | "slow-decode"
  | "host-busy";

export interface StreamQualityUpdate {
  availability: "measured" | "unavailable";
  metrics?: StreamQualityMetrics;
  warning?: StreamQualityWarning;
}

interface InboundCounters {
  atMs: number;
  /** Identity of the inbound track; a new track restarts every delta. */
  streamKey?: number;
  bytes?: number;
  frames?: number;
  displayedFrames?: number;
  packetsReceived?: number;
  packetsLost?: number;
  totalDecodeTime?: number;
  jitterBufferDelay?: number;
  jitterBufferEmittedCount?: number;
  route?: RemoteStatsRoute;
  codec?: RemoteVideoCodec;
  audio?: { streamKey?: number; bytes?: number; packetsReceived?: number; packetsLost?: number };
}

const SAMPLE_MS = 2_000;
const MAX_STATS = 128;
const MAX_MEAN_MS = 10_000;
const MAX_ROUND_TRIP_MS = 60_000;
const PACKET_LOSS_WARN_PERCENT = 5;
const JITTER_WARN_MS = 80;
const LATENCY_WARN_MS = 150;
/** A frame cannot be decoded inside a 30 fps budget once it costs this much. */
const DECODE_WARN_MS = 33;

function finiteNonnegative(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function optionalRounded(value: number | undefined, decimals = 1): number | undefined {
  return value === undefined ? undefined : Number(value.toFixed(decimals));
}

/** Interval first, cumulative ratio only as a cold-start fallback. */
function meanMilliseconds(
  deltaTotal: number | undefined,
  deltaCount: number | undefined,
  cumulativeTotal: number | undefined,
  cumulativeCount: number | undefined,
): number | undefined {
  let usable: { total: number; count: number } | null = null;
  if (deltaTotal !== undefined && deltaCount !== undefined && deltaCount > 0 && deltaTotal >= 0)
    usable = { total: deltaTotal, count: deltaCount };
  else if (cumulativeTotal !== undefined && cumulativeCount !== undefined && cumulativeCount > 0)
    usable = { total: cumulativeTotal, count: cumulativeCount };
  if (!usable) return undefined;
  const mean = (usable.total * 1_000) / usable.count;
  return Number.isFinite(mean) && mean >= 0 && mean <= MAX_MEAN_MS
    ? Number(mean.toFixed(1))
    : undefined;
}

/** The single bounded inbound-video selection rule, shared with playback freshness. */
export function selectVideoInboundStat(report: readonly unknown[]): RemoteInboundVideoStats | null {
  for (const item of report.slice(0, MAX_STATS)) {
    if (!item || typeof item !== "object") continue;
    const stat = item as Record<string, unknown>;
    if (
      stat.type === "inbound-rtp" &&
      (stat.kind === "video" || stat.mediaType === "video") &&
      stat.isRemote !== true
    ) {
      return stat as unknown as RemoteInboundVideoStats;
    }
  }
  return null;
}

function selectAudioInboundStat(report: readonly unknown[]): RemoteInboundAudioStats | null {
  for (const item of report.slice(0, MAX_STATS)) {
    if (!item || typeof item !== "object") continue;
    const stat = item as Record<string, unknown>;
    if (stat.type === "inbound-rtp" && stat.kind === "audio" && stat.isRemote !== true)
      return stat as unknown as RemoteInboundAudioStats;
  }
  return null;
}

type AudioCounters = NonNullable<InboundCounters["audio"]>;

function audioBitrateKbps(
  before: AudioCounters,
  counters: AudioCounters,
  elapsed: number,
): number | undefined {
  if (counters.bytes === undefined || before.bytes === undefined) return undefined;
  if (counters.bytes < before.bytes) return undefined;
  return Math.round(((counters.bytes - before.bytes) * 8) / elapsed);
}

function audioLossPercent(before: AudioCounters, counters: AudioCounters): number | undefined {
  if (
    counters.packetsReceived === undefined ||
    counters.packetsLost === undefined ||
    before.packetsReceived === undefined ||
    before.packetsLost === undefined ||
    counters.packetsReceived < before.packetsReceived ||
    counters.packetsLost < before.packetsLost
  )
    return undefined;
  const received = counters.packetsReceived - before.packetsReceived;
  const lost = counters.packetsLost - before.packetsLost;
  return received + lost > 0 ? optionalRounded((lost / (received + lost)) * 100) : undefined;
}

/** Codec, rate and loss for the audio stream, once there is anything to say. */
function readAudioMetrics(
  stat: RemoteInboundAudioStats | null,
  atMs: number,
  previous: InboundCounters | null,
): { metrics?: StreamAudioMetrics; counters?: InboundCounters["audio"] } {
  if (!stat) return {};
  const counters = {
    streamKey: finiteNonnegative(stat.streamKey),
    bytes: finiteNonnegative(stat.bytesReceived),
    packetsReceived: finiteNonnegative(stat.packetsReceived),
    packetsLost: finiteNonnegative(stat.packetsLost),
  };
  const metrics: StreamAudioMetrics = {};
  if (stat.codec === "opus" || stat.codec === "other") metrics.codec = stat.codec;
  const before = previous?.audio;
  const elapsed = previous ? atMs - previous.atMs : 0;
  if (before && before.streamKey === counters.streamKey && elapsed >= 500 && elapsed <= 30_000) {
    const bitrate = audioBitrateKbps(before, counters, elapsed);
    if (bitrate !== undefined) metrics.bitrateKbps = bitrate;
    const loss = audioLossPercent(before, counters);
    if (loss !== undefined) metrics.packetLossPercent = loss;
  }
  return Object.keys(metrics).length > 0 ? { metrics, counters } : { counters };
}

/** True when two samples describe the same continuous inbound stream. */
function sameStream(previous: InboundCounters, current: InboundCounters): boolean {
  if (previous.streamKey !== undefined && current.streamKey !== undefined)
    return previous.streamKey === current.streamKey;
  if (previous.route !== current.route || previous.codec !== current.codec) return false;
  // No stream identity available: a decreased counter is the only safe signal.
  return (
    (previous.frames === undefined ||
      current.frames === undefined ||
      current.frames >= previous.frames) &&
    (previous.bytes === undefined || current.bytes === undefined || current.bytes >= previous.bytes)
  );
}

function addCounterDeltas(
  metrics: StreamQualityMetrics,
  current: InboundCounters,
  previous: InboundCounters | null,
): void {
  if (!previous || !sameStream(previous, current)) return;
  const elapsed = current.atMs - previous.atMs;
  if (elapsed < 500 || elapsed > 30_000) return;
  if (
    current.bytes !== undefined &&
    previous.bytes !== undefined &&
    current.bytes >= previous.bytes
  ) {
    metrics.bitrateKbps = optionalRounded(((current.bytes - previous.bytes) * 8) / elapsed);
  }
  if (
    current.frames !== undefined &&
    previous.frames !== undefined &&
    current.frames >= previous.frames
  ) {
    const decodedDelta = current.frames - previous.frames;
    metrics.decodedFps = optionalRounded((decodedDelta * 1_000) / elapsed);
    metrics.meanDecodeMs = meanMilliseconds(
      current.totalDecodeTime !== undefined && previous.totalDecodeTime !== undefined
        ? current.totalDecodeTime - previous.totalDecodeTime
        : undefined,
      decodedDelta,
      current.totalDecodeTime,
      current.frames,
    );
  }
  if (
    current.displayedFrames !== undefined &&
    previous.displayedFrames !== undefined &&
    current.displayedFrames >= previous.displayedFrames
  ) {
    metrics.displayedFps = optionalRounded(
      ((current.displayedFrames - previous.displayedFrames) * 1_000) / elapsed,
    );
  }
  metrics.jitterBufferDelayMs = meanMilliseconds(
    current.jitterBufferDelay !== undefined && previous.jitterBufferDelay !== undefined
      ? current.jitterBufferDelay - previous.jitterBufferDelay
      : undefined,
    current.jitterBufferEmittedCount !== undefined &&
      previous.jitterBufferEmittedCount !== undefined
      ? current.jitterBufferEmittedCount - previous.jitterBufferEmittedCount
      : undefined,
    current.jitterBufferDelay,
    current.jitterBufferEmittedCount,
  );
  addPacketLoss(metrics, current, previous);
}

function addPacketLoss(
  metrics: StreamQualityMetrics,
  current: InboundCounters,
  previous: InboundCounters,
): void {
  if (
    current.packetsReceived === undefined ||
    current.packetsLost === undefined ||
    previous.packetsReceived === undefined ||
    previous.packetsLost === undefined ||
    current.packetsReceived < previous.packetsReceived ||
    current.packetsLost < previous.packetsLost
  )
    return;
  const received = current.packetsReceived - previous.packetsReceived;
  const lost = current.packetsLost - previous.packetsLost;
  if (received + lost > 0) {
    metrics.packetLossPercent = optionalRounded((lost / (received + lost)) * 100);
  }
}

/** Delta counters reset on a new stream, a clock rollback, or counter rollover. */
export function readStreamQuality(
  report: readonly unknown[],
  atMs: number,
  previous: InboundCounters | null,
): { metrics: StreamQualityMetrics; counters: InboundCounters } | null {
  const stat = selectVideoInboundStat(report);
  if (!stat || !Number.isFinite(atMs)) return null;
  const counters: InboundCounters = {
    atMs,
    streamKey: finiteNonnegative(stat.streamKey),
    bytes: finiteNonnegative(stat.bytesReceived),
    frames: finiteNonnegative(stat.framesDecoded),
    displayedFrames: finiteNonnegative(stat.framesRendered),
    packetsReceived: finiteNonnegative(stat.packetsReceived),
    packetsLost: finiteNonnegative(stat.packetsLost),
    totalDecodeTime: finiteNonnegative(stat.totalDecodeTime),
    jitterBufferDelay: finiteNonnegative(stat.jitterBufferDelay),
    jitterBufferEmittedCount: finiteNonnegative(stat.jitterBufferEmittedCount),
    route: stat.route,
    codec: stat.codec,
  };
  const metrics: StreamQualityMetrics = { measuredAtMs: atMs };
  const width = finiteNonnegative(stat.frameWidth);
  const height = finiteNonnegative(stat.frameHeight);
  if (width && height) {
    metrics.width = Math.floor(width);
    metrics.height = Math.floor(height);
  }
  if (counters.frames !== undefined) metrics.decodedFrames = Math.floor(counters.frames);
  if (counters.displayedFrames !== undefined)
    metrics.displayedFrames = Math.floor(counters.displayedFrames);
  const reportedFps = finiteNonnegative(stat.framesPerSecond);
  if (reportedFps !== undefined) metrics.decodedFps = optionalRounded(reportedFps);
  const jitter = finiteNonnegative(stat.jitter);
  if (jitter !== undefined) metrics.jitterMs = optionalRounded(jitter * 1_000);
  const roundTrip = finiteNonnegative(stat.roundTripTimeMs);
  if (roundTrip !== undefined && roundTrip <= MAX_ROUND_TRIP_MS)
    metrics.roundTripTimeMs = Math.round(roundTrip);
  addMeasuredKinds(metrics, stat);
  addCounterDeltas(metrics, counters, previous);
  const audio = readAudioMetrics(selectAudioInboundStat(report), atMs, previous);
  if (audio.metrics) metrics.audio = audio.metrics;
  if (audio.counters) counters.audio = audio.counters;
  if (metrics.meanDecodeMs === undefined)
    metrics.meanDecodeMs = meanMilliseconds(
      undefined,
      undefined,
      counters.totalDecodeTime,
      counters.frames,
    );
  if (metrics.jitterBufferDelayMs === undefined)
    metrics.jitterBufferDelayMs = meanMilliseconds(
      undefined,
      undefined,
      counters.jitterBufferDelay,
      counters.jitterBufferEmittedCount,
    );
  return { metrics, counters };
}

function addMeasuredKinds(metrics: StreamQualityMetrics, stat: RemoteInboundVideoStats): void {
  if (stat.route === "direct" || stat.route === "relay") metrics.route = stat.route;
  if (["vp8", "vp9", "av1", "h264", "h265"].includes(stat.codec ?? "")) metrics.codec = stat.codec;
  if (stat.decoder === "hardware" || stat.decoder === "software") metrics.decoder = stat.decoder;
  if (stat.encoder === "hardware" || stat.encoder === "software") metrics.encoder = stat.encoder;
  const encodeMs = finiteNonnegative(stat.hostEncodeMs);
  if (encodeMs !== undefined && encodeMs <= 1_000) metrics.hostEncodeMs = optionalRounded(encodeMs);
  const hostFps = finiteNonnegative(stat.hostFps);
  if (hostFps !== undefined && hostFps <= 240) metrics.hostFps = optionalRounded(hostFps);
  if (["none", "cpu", "bandwidth", "other"].includes(stat.hostLimited ?? ""))
    metrics.hostLimited = stat.hostLimited;
}

function qualityWarning(metrics: StreamQualityMetrics): StreamQualityWarning | undefined {
  if (
    metrics.packetLossPercent !== undefined &&
    metrics.packetLossPercent >= PACKET_LOSS_WARN_PERCENT
  )
    return "packet-loss";
  if (metrics.jitterMs !== undefined && metrics.jitterMs >= JITTER_WARN_MS) return "high-jitter";
  if (metrics.roundTripTimeMs !== undefined && metrics.roundTripTimeMs >= LATENCY_WARN_MS)
    return "high-latency";
  if (metrics.meanDecodeMs !== undefined && metrics.meanDecodeMs >= DECODE_WARN_MS)
    return "slow-decode";
  // The host says its own encoder is held back by CPU: evidence from the sender, not a guess.
  if (metrics.hostLimited === "cpu") return "host-busy";
  return undefined;
}

/** One short line for the stats overlay, or null while nothing about audio is known. */
export function describeAudioMetrics(audio: StreamAudioMetrics | undefined): string | null {
  if (!audio) return null;
  const parts = [
    audio.codec === "opus" ? "Opus" : audio.codec === "other" ? "audio" : null,
    audio.bitrateKbps !== undefined ? `${audio.bitrateKbps} kbps` : null,
    audio.packetLossPercent !== undefined ? `${audio.packetLossPercent}% loss` : null,
  ].filter(Boolean);
  return parts.length > 0 ? `Audio ${parts.join(" ")}` : null;
}

/** One monitor belongs to one peer session. Stop it before replacing that peer. */
export function startStreamQualityMonitor(input: {
  readStats?: () => Promise<readonly unknown[]>;
  onUpdate(update: StreamQualityUpdate): void;
  nowMs?: () => number;
  intervalMs?: number;
}): () => void {
  let disposed = false;
  let previous: InboundCounters | null = null;
  let pendingWarning: StreamQualityWarning | undefined;
  let pendingCount = 0;
  let currentWarning: StreamQualityWarning | undefined;
  let clearCount = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const interval = Math.max(1_000, Math.min(10_000, input.intervalMs ?? SAMPLE_MS));
  if (!input.readStats) {
    input.onUpdate({ availability: "unavailable" });
    return () => {};
  }
  const readStats = input.readStats;
  const tick = async () => {
    try {
      const report = await readStats();
      if (disposed) return;
      const result = readStreamQuality(report, (input.nowMs ?? Date.now)(), previous);
      if (!result) {
        previous = null;
        pendingWarning = undefined;
        pendingCount = 0;
        currentWarning = undefined;
        clearCount = 0;
        input.onUpdate({ availability: "unavailable" });
      } else {
        previous = result.counters;
        const warning = qualityWarning(result.metrics);
        if (warning) {
          clearCount = 0;
          pendingCount = pendingWarning === warning ? pendingCount + 1 : 1;
          pendingWarning = warning;
          if (pendingCount >= 3) currentWarning = warning;
        } else {
          pendingWarning = undefined;
          pendingCount = 0;
          clearCount += 1;
          if (clearCount >= 2) currentWarning = undefined;
        }
        input.onUpdate({
          availability: "measured",
          metrics: result.metrics,
          warning: currentWarning,
        });
      }
    } catch {
      if (!disposed) {
        previous = null;
        pendingWarning = undefined;
        pendingCount = 0;
        currentWarning = undefined;
        clearCount = 0;
        input.onUpdate({ availability: "unavailable" });
      }
    } finally {
      if (!disposed) timer = setTimeout(() => void tick(), interval);
    }
  };
  void tick();
  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
  };
}
