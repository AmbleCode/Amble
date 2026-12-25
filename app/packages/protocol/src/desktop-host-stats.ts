/**
 * Live encoder telemetry a desktop host sends the viewing device on the direct
 * input channel (`DIRECT_INPUT_CHANNEL`), so the viewer's stats overlay can show
 * what the host really encodes with. It travels beside the protected-window
 * notice, so it exists for control sessions only.
 *
 * COMPAT(hostStats): one JSON object with `type: "host-stats"`. A viewer that
 * does not know it drops it (its notice parsers ignore other types), and a host
 * that never sends it leaves the overlay as it was. Every field is a bounded
 * number or a fixed word. The host's raw encoder implementation string (driver
 * and library names) is classified on the host and never sent.
 */
import { z } from "zod";

/** Largest serialized message either side accepts. */
export const HOST_STATS_MAX_MESSAGE_LENGTH = 512;

export const HostStatsCodecSchema = z.enum(["h264", "vp8", "vp9", "av1", "h265"]);
export const HostStatsEncoderKindSchema = z.enum(["hardware", "software"]);

export const HostStatsSchema = z.object({
  type: z.literal("host-stats"),
  /** Absent when the engine does not report an implementation, or it is not recognised. */
  encoder: HostStatsEncoderKindSchema.optional(),
  codec: HostStatsCodecSchema.optional(),
  /** Mean encode time per frame over the last sample interval. */
  encodeMs: z.number().min(0).max(1_000).optional(),
  fps: z.number().min(0).max(240).optional(),
  width: z.number().int().min(0).max(16_384).optional(),
  height: z.number().int().min(0).max(16_384).optional(),
  limited: z.enum(["none", "cpu", "bandwidth", "other"]).optional(),
});
export type HostStats = z.infer<typeof HostStatsSchema>;

/** Returns null for anything oversized, malformed or of another shape. */
export function parseHostStats(data: unknown): HostStats | null {
  if (typeof data !== "string" || data.length > HOST_STATS_MAX_MESSAGE_LENGTH) return null;
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  const parsed = HostStatsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Hardware or software from the engine's own implementation string. Anything
 * not recognised is `undefined`: a guess is never reported as a measurement.
 * The names matched are the ones seen in Chromium 152 sender statistics on
 * Windows: "MediaFoundationVideoEncodeAccelerator (...)" is the GPU encoder;
 * "libvpx", "libaom" and "OpenH264" are software. Other platforms' names are
 * matched by their well-known class names but have not been measured here.
 *
 * Self-contained on purpose: the desktop host embeds this function's source in
 * its capture page, which cannot import. Keep it free of outside references.
 */
export function classifyEncoderImplementation(
  implementation: unknown,
  powerEfficient?: unknown,
): "hardware" | "software" | undefined {
  if (
    typeof implementation !== "string" ||
    implementation.length === 0 ||
    implementation.length > 200
  )
    return undefined;
  const text = implementation.toLowerCase();
  if (/(libvpx|libaom|openh264|x264|ffmpeg|software)/.test(text)) return "software";
  if (
    /(mediafoundation|videotoolbox|vaapi|nvenc|encodeaccelerator|\bamf\b|quicksync|\bqsv\b)/.test(
      text,
    )
  )
    return "hardware";
  if (text.startsWith("external") && powerEfficient === true) return "hardware";
  return undefined;
}

/** One raw WebRTC outbound sample, already reduced to plain values by the capture page. */
export interface HostStatsSample {
  implementation?: unknown;
  powerEfficient?: unknown;
  /** Upper-case family from the codec mime type, for example "H264" or "AV1". */
  codec?: unknown;
  encodeMs?: unknown;
  fps?: unknown;
  width?: unknown;
  height?: unknown;
  limited?: unknown;
}

/**
 * Builds the one bounded message from a sample. The classifier is passed in
 * so this function stays self-contained for embedding, like the one above.
 */
export function buildHostStatsMessage(
  sample: HostStatsSample,
  classify: (
    implementation: unknown,
    powerEfficient?: unknown,
  ) => "hardware" | "software" | undefined,
): Record<string, unknown> {
  const message: Record<string, unknown> = { type: "host-stats" };
  const kind = classify(sample.implementation, sample.powerEfficient);
  if (kind) message.encoder = kind;
  const family = typeof sample.codec === "string" ? sample.codec.toLowerCase() : "";
  if (["h264", "vp8", "vp9", "av1", "h265"].includes(family)) message.codec = family;
  const bounded = (value: unknown, max: number): number | undefined =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max
      ? value
      : undefined;
  const encodeMs = bounded(sample.encodeMs, 1000);
  if (encodeMs !== undefined) message.encodeMs = Math.round(encodeMs * 10) / 10;
  const fps = bounded(sample.fps, 240);
  if (fps !== undefined) message.fps = Math.round(fps * 10) / 10;
  const width = bounded(sample.width, 16384);
  const height = bounded(sample.height, 16384);
  if (width !== undefined && height !== undefined) {
    message.width = Math.floor(width);
    message.height = Math.floor(height);
  }
  if (["none", "cpu", "bandwidth", "other"].includes(sample.limited as string))
    message.limited = sample.limited;
  return message;
}
