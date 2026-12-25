/**
 * Measured viewer decode capability for 10-bit video, shown in the stats overlay.
 * Asks the browser (MediaCapabilities) what this device can decode; it never claims
 * HDR display, only that the decoder exists and whether it is hardware accelerated.
 */

export type DecodeSupport = "hardware" | "software" | "none" | "unknown";

export interface DecodeCapability {
  readonly hevcMain10: DecodeSupport;
  readonly av110Bit: DecodeSupport;
  readonly vp9Profile2: DecodeSupport;
}

interface DecodingResult {
  supported: boolean;
  powerEfficient?: boolean;
}

export interface DecodingProbe {
  decodingInfo(config: unknown): Promise<DecodingResult>;
}

const FRAME = { width: 1920, height: 1080, bitrate: 20_000_000, framerate: 60 };

const PROBES = {
  hevcMain10: { contentType: 'video/mp4; codecs="hvc1.2.4.L120.B0"' },
  av110Bit: { contentType: 'video/mp4; codecs="av01.0.08M.10"' },
  vp9Profile2: { contentType: 'video/webm; codecs="vp09.02.10.10"' },
} as const;

async function probe(media: DecodingProbe, contentType: string): Promise<DecodeSupport> {
  try {
    const result = await media.decodingInfo({ type: "file", video: { contentType, ...FRAME } });
    if (!result.supported) return "none";
    return result.powerEfficient ? "hardware" : "software";
  } catch {
    return "unknown";
  }
}

export async function measureDecodeCapability(
  media: DecodingProbe | undefined = typeof navigator === "undefined"
    ? undefined
    : (navigator.mediaCapabilities as DecodingProbe | undefined),
): Promise<DecodeCapability> {
  if (!media?.decodingInfo) {
    return { hevcMain10: "unknown", av110Bit: "unknown", vp9Profile2: "unknown" };
  }
  const [hevcMain10, av110Bit, vp9Profile2] = await Promise.all([
    probe(media, PROBES.hevcMain10.contentType),
    probe(media, PROBES.av110Bit.contentType),
    probe(media, PROBES.vp9Profile2.contentType),
  ]);
  return { hevcMain10, av110Bit, vp9Profile2 };
}

const SUPPORT_TEXT: Record<DecodeSupport, string> = {
  hardware: "hardware",
  software: "software only",
  none: "no",
  unknown: "unknown",
};

export function decodeCapabilityText(capability: DecodeCapability | null): string | null {
  if (!capability) return null;
  return [
    `10-bit decode: HEVC Main10 ${SUPPORT_TEXT[capability.hevcMain10]}`,
    `AV1 ${SUPPORT_TEXT[capability.av110Bit]}`,
    `VP9 profile 2 ${SUPPORT_TEXT[capability.vp9Profile2]}`,
  ].join(" · ");
}
