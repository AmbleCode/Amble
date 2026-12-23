import {
  parseGamepadHostMessage,
  type GamepadHostMessage,
} from "@getpaseo/protocol/desktop-gamepad-channel";
import {
  parseElevatedHostMessage,
  type ElevatedHostMessage,
} from "@getpaseo/protocol/desktop-elevated-channel";
import { parseHostStats, type HostStats } from "@getpaseo/protocol/desktop-host-stats";
import {
  DIRECT_INPUT_CHANNEL,
  parseInputProtectedNotice,
  type StreamIceServer,
  type StreamSignal,
} from "@getpaseo/protocol/remote-desktop";
import { offeredVideoFamilies, orderAnswerCodecs } from "./codec-preference";
import {
  NATIVE_AUDIO_STATS_SANITIZER_SOURCE,
  NATIVE_AUDIO_SYNC_SOURCE,
  NATIVE_OPUS_ANSWER_SOURCE,
  NATIVE_STATS_SANITIZER_SOURCE,
  NATIVE_TRACK_JOIN_SOURCE,
} from "./native-page-helpers.generated";

/**
 * Viewer-side WebRTC helpers for a `remote-app` session.
 *
 * The host capture page creates the offer; the viewer answers and exchanges
 * ICE candidates. Everything here is structural so tests can drive a fake
 * peer without a browser WebRTC stack, and the browser-only guard in
 * `createWebRtcPeer` fails closed on runtimes without `RTCPeerConnection`.
 */

export interface RemotePeerCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

/** Mirrors `RTCSdpType` without depending on the DOM lib name. */
export type RemoteSdpType = "offer" | "answer" | "pranswer" | "rollback";

/** The transport states a viewer reacts to; every other state is ignored. */
export type RemotePeerConnectionState = "connected" | "disconnected" | "failed" | "other";

/**
 * Direct host/LAN (including STUN-reflexive) versus a relayed TURN path.
 * The candidate addresses themselves never leave the peer.
 */
export type RemoteStatsRoute = "direct" | "relay";

/** Negotiated codec families this product can actually display. */
export type RemoteVideoCodec = "vp8" | "vp9" | "av1" | "h264" | "h265";

/**
 * Hardware or software, classified from the engine's own implementation
 * string. The string is never forwarded: it can carry library versions, build
 * paths and driver names. `decoder` describes this client's decoding; `encoder`
 * is only reported when the peer genuinely sends encoding telemetry.
 */
export type RemoteVideoEngineKind = "hardware" | "software";

/**
 * One bounded video inbound report. Every field is a number, a fixed enum or
 * absent; no address, URL, candidate, SDP or implementation string crosses
 * this boundary.
 */
export interface RemoteInboundVideoStats {
  type: "inbound-rtp";
  kind: "video";
  /**
   * Client-local identity of this inbound track, hashed from the engine's own
   * stream identifier. A new track on the same peer gets a different key, so
   * rate and mean calculations restart instead of mixing two streams. The key
   * reveals nothing about the stream itself.
   */
  streamKey: number;
  bytesReceived?: number;
  framesDecoded?: number;
  framesReceived?: number;
  framesRendered?: number;
  packetsReceived?: number;
  packetsLost?: number;
  frameWidth?: number;
  frameHeight?: number;
  framesPerSecond?: number;
  /** Interarrival jitter in seconds, as reported by the engine. */
  jitter?: number;
  /** Cumulative seconds spent in the jitter buffer. */
  jitterBufferDelay?: number;
  /** Cumulative frames released from the jitter buffer. */
  jitterBufferEmittedCount?: number;
  /** Cumulative seconds spent decoding. */
  totalDecodeTime?: number;
  roundTripTimeMs?: number;
  route?: RemoteStatsRoute;
  codec?: RemoteVideoCodec;
  decoder?: RemoteVideoEngineKind;
  encoder?: RemoteVideoEngineKind;
  /**
   * What the host itself reports about its encoder over the input channel
   * (`HostStats`). Absent for a host or session that does not send it.
   */
  hostEncodeMs?: number;
  hostFps?: number;
  hostLimited?: "none" | "cpu" | "bandwidth" | "other";
}

/**
 * What the viewer asks of the host's audio encoder. "default" leaves the
 * negotiated offer untouched, which today is a mono-coded Opus stream near
 * 32 kbps. The other tiers request stereo Opus at a ceiling in kbps.
 */
export type RemoteAudioQuality = "default" | "stereo" | "high" | "highest";

/** The Opus bitrate each non-default tier asks for. Measured on Electron 44. */
export const REMOTE_AUDIO_KBPS: Readonly<Record<Exclude<RemoteAudioQuality, "default">, number>> = {
  stereo: 64,
  high: 128,
  highest: 256,
};

/** The ceiling for a tier in kbps, or 0 when the offer should be answered as given. */
export function remoteAudioKbps(quality: RemoteAudioQuality | undefined): number {
  return quality && quality !== "default" ? REMOTE_AUDIO_KBPS[quality] : 0;
}

/**
 * One bounded audio inbound report: the codec family, cumulative counters and
 * nothing that identifies the host or the network. The channel count in codec
 * statistics is the codec's (2 for Opus) and says nothing about how the sender
 * coded the audio, so it is left out.
 */
export interface RemoteInboundAudioStats {
  type: "inbound-rtp";
  kind: "audio";
  streamKey: number;
  codec?: "opus" | "other";
  bytesReceived?: number;
  packetsReceived?: number;
  packetsLost?: number;
  /** Interarrival jitter in seconds, as reported by the engine. */
  jitter?: number;
}

export interface RemotePeer {
  setRemoteDescription(description: { type: RemoteSdpType; sdp?: string }): Promise<void>;
  createAnswer(): Promise<{ sdp?: string }>;
  setLocalDescription(description: { type: RemoteSdpType; sdp?: string }): Promise<void>;
  addIceCandidate(candidate: {
    candidate: string;
    sdpMid?: string;
    sdpMLineIndex?: number;
  }): Promise<void>;
  readonly localDescription: { sdp?: string | null } | null;
  setIceCandidateHandler(handler: (event: { candidate: RemotePeerCandidate | null }) => void): void;
  setTrackHandler(handler: (event: { streams: readonly unknown[] }) => void): void;
  /**
   * Optional because the fake peers in tests need not model transport state;
   * the viewer only reconnects when an implementation reports a drop.
   */
  setConnectionStateHandler?(handler: (state: RemotePeerConnectionState) => void): void;
  /**
   * Sends one serialized input event on the host's direct channel (ADR-0336).
   * False when that channel is not open, so the caller uses the daemon path.
   */
  sendInput?(data: string): boolean;
  /** Reports the host's protected window notice from that channel. */
  setInputProtectedHandler?(handler: (value: boolean) => void): void;
  /**
   * COMPAT(elevatedChannel): elevated-input messages on that same channel. A
   * peer without them (a phone page today) leaves these out and the viewer keeps
   * ordinary input.
   */
  sendElevated?(text: string): boolean;
  setElevatedHandler?(handler: (message: ElevatedHostMessage) => void): void;
  /** The host's latest encoder report, or null before the first one. */
  readonly hostStats?: HostStats | null;
  /**
   * COMPAT(gamepadChannel): gamepad messages on that same channel. A peer
   * without them leaves these out and the viewer never offers gamepads.
   */
  sendGamepad?(text: string): boolean;
  setGamepadHandler?(handler: (message: GamepadHostMessage) => void): void;
  /**
   * Sanitized consumer reads only aggregate inbound media counters. A peer
   * implementation returns the same bounded shape the browser peer produces,
   * so the native page can be measured identically.
   */
  getStats?(): Promise<readonly unknown[]>;
  close(): void;
}

/** An `RTCStatsReport`, a plain entry list, or anything else with entries. */
export type RemoteStatsLike =
  | Map<string, unknown>
  | ReadonlyArray<readonly [string, unknown]>
  | { entries(): Iterable<readonly [string, unknown]> };

/**
 * Reduces an `RTCStatsReport` to bounded, enumerable values: inbound video
 * counters, the negotiated codec family, this client's decoder classification,
 * the selected-pair round trip time and whether that pair is direct or relayed.
 *
 * This function is deliberately self-contained — no module-scope reference, no
 * import, no closure — so the authored native page can embed it verbatim with
 * `nativeStatsSanitizerSource()` instead of keeping a second sanitizer.
 */
// oxlint-disable-next-line complexity -- Serialized into the native page; the bounded reducer must be self-contained.
export function sanitizeInboundVideoStats(report: RemoteStatsLike): RemoteInboundVideoStats[] {
  const entries: Array<readonly [string, unknown]> = [];
  const reportEntries = Array.isArray(report) ? report : report.entries();
  for (const entry of reportEntries) {
    entries.push(entry);
    if (entries.length === 128) break;
  }
  const MAX_BYTE_COUNTER = 9007199254740991;
  const MAX_FRAME_COUNTER = 1099511627776;
  const MAX_DIMENSION = 16384;
  const MAX_FRAME_RATE = 240;
  const MAX_SECONDS = 2147483648;
  const MAX_TEXT_LENGTH = 256;
  const byId = new Map<string, Record<string, unknown>>();
  for (const entry of entries) {
    const value = entry[1];
    if (value && typeof value === "object") {
      const stat = value as Record<string, unknown>;
      byId.set(String(entry[0]), stat);
      if (typeof stat.id === "string" && stat.id.length <= MAX_TEXT_LENGTH) byId.set(stat.id, stat);
    }
  }
  const list = Array.from(new Set(byId.values())).slice(0, 128);
  const bounded = (value: unknown, max: number): number | undefined =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max
      ? value
      : undefined;
  const codecFamily = (mimeType: unknown): string | undefined => {
    if (typeof mimeType !== "string" || mimeType.length > MAX_TEXT_LENGTH) return undefined;
    const family = mimeType.split("/")[1]?.toLowerCase().split(".")[0];
    if (family === "vp8" || family === "vp9") return family;
    if (family === "av1" || family === "av1x") return "av1";
    if (family === "h264" || family === "avc1") return "h264";
    if (family === "h265" || family === "hev1" || family === "hvc1") return "h265";
    return undefined;
  };
  // Classification only: the implementation string itself never leaves here.
  const engineKind = (implementation: unknown): string | undefined => {
    if (
      typeof implementation !== "string" ||
      implementation.length === 0 ||
      implementation.length > MAX_TEXT_LENGTH
    )
      return undefined;
    const text = implementation.toLowerCase();
    if (
      /(hardware|nvenc|nvidia|rtx|qsv|vaapi|videotoolbox|mediafoundation|d3d11|dxva|\bamf\b)/.test(
        text,
      )
    )
      return "hardware";
    if (/(software|libvpx|libaom|openh264|x264|ffmpeg)/.test(text)) return "software";
    return undefined;
  };
  // A stable numeric key for one inbound track. Hashing keeps the raw
  // engine's stream identifier out of the payload while still letting a viewer
  // tell "same track" from "new track".
  const streamKey = (stat: Record<string, unknown>): number => {
    const source = `${String(stat.id ?? "")}|${String(stat.ssrc ?? "")}`;
    let hash = 2166136261;
    for (let index = 0; index < source.length; index += 1) {
      hash ^= source.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) % 2147483647 || 1;
  };
  const codecs = new Map<string, Record<string, unknown>>();
  const candidates = new Map<string, Record<string, unknown>>();
  let transport: Record<string, unknown> | undefined;
  let nominated: Record<string, unknown> | undefined;
  for (const stat of list) {
    if (stat.type === "codec" && typeof stat.id === "string") codecs.set(stat.id, stat);
    else if (
      (stat.type === "local-candidate" || stat.type === "remote-candidate") &&
      typeof stat.id === "string"
    )
      candidates.set(stat.id, stat);
    else if (stat.type === "transport") transport ??= stat;
    else if (stat.type === "candidate-pair" && stat.state === "succeeded" && stat.nominated)
      nominated ??= stat;
  }
  const selectedId =
    typeof transport?.selectedCandidatePairId === "string" ? transport.selectedCandidatePairId : "";
  const pair = byId.get(selectedId) ?? (nominated?.state === "succeeded" ? nominated : undefined);
  let route: string | undefined;
  let roundTripTimeMs: number | undefined;
  if (pair) {
    const types = [pair.localCandidateId, pair.remoteCandidateId].map((id) => {
      const candidate = typeof id === "string" ? (byId.get(id) ?? candidates.get(id)) : undefined;
      return candidate?.candidateType;
    });
    if (types.some((type) => type === "relay")) route = "relay";
    else if (types.every((type) => type === "host" || type === "srflx" || type === "prflx"))
      route = "direct";
    const seconds = bounded(pair.currentRoundTripTime, 60);
    if (seconds !== undefined) roundTripTimeMs = Number((seconds * 1000).toFixed(1));
  }
  const result: RemoteInboundVideoStats[] = [];
  for (const stat of list) {
    if (
      stat.type !== "inbound-rtp" ||
      (stat.kind !== "video" && stat.mediaType !== "video") ||
      stat.isRemote === true
    )
      continue;
    const codec =
      typeof stat.codecId === "string" ? (codecs.get(stat.codecId) ?? undefined) : undefined;
    const sanitized: RemoteInboundVideoStats = {
      type: "inbound-rtp",
      kind: "video",
      streamKey: streamKey(stat),
    };
    const numbers: Array<[string, unknown, number]> = [
      ["bytesReceived", stat.bytesReceived, MAX_BYTE_COUNTER],
      ["framesDecoded", stat.framesDecoded, MAX_FRAME_COUNTER],
      ["framesReceived", stat.framesReceived, MAX_FRAME_COUNTER],
      ["framesRendered", stat.framesRendered, MAX_FRAME_COUNTER],
      ["packetsReceived", stat.packetsReceived, MAX_BYTE_COUNTER],
      ["packetsLost", stat.packetsLost, MAX_BYTE_COUNTER],
      ["frameWidth", stat.frameWidth, MAX_DIMENSION],
      ["frameHeight", stat.frameHeight, MAX_DIMENSION],
      ["framesPerSecond", stat.framesPerSecond, MAX_FRAME_RATE],
      ["jitter", stat.jitter, MAX_SECONDS],
      ["jitterBufferDelay", stat.jitterBufferDelay, MAX_SECONDS],
      ["jitterBufferEmittedCount", stat.jitterBufferEmittedCount, MAX_FRAME_COUNTER],
      ["totalDecodeTime", stat.totalDecodeTime, MAX_SECONDS],
    ];
    for (const field of numbers) {
      const value = bounded(field[1], field[2]);
      if (value !== undefined) (sanitized as unknown as Record<string, unknown>)[field[0]] = value;
    }
    const family = codecFamily(codec?.mimeType);
    if (family) sanitized.codec = family as RemoteVideoCodec;
    // `decoderImplementation` describes this client's decoder. It is never
    // presented as the host's encoder.
    const decoder = engineKind(stat.decoderImplementation);
    if (decoder) sanitized.decoder = decoder as RemoteVideoEngineKind;
    if (route) sanitized.route = route as RemoteStatsRoute;
    if (roundTripTimeMs !== undefined) sanitized.roundTripTimeMs = roundTripTimeMs;
    result.push(sanitized);
  }
  // Actual encoding telemetry only: a peer that also sends video reports which
  // codec its own outbound encoder negotiated.
  for (const stat of list) {
    if (stat.type !== "outbound-rtp" || (stat.kind !== "video" && stat.mediaType !== "video"))
      continue;
    const encoder = engineKind(stat.encoderImplementation);
    if (!encoder) continue;
    for (const inbound of result) inbound.encoder = encoder as RemoteVideoEngineKind;
  }
  return result.slice(0, 4);
}

/**
 * Adds what the host itself reported about its encoder. A kind the viewer measured
 * from its own outbound stats is kept; the host's word fills the gap.
 */
export function withHostStats(
  inbound: RemoteInboundVideoStats[],
  stats: HostStats | null,
): RemoteInboundVideoStats[] {
  if (!stats) return inbound;
  return inbound.map((item) => ({
    ...item,
    ...(item.encoder === undefined && stats.encoder ? { encoder: stats.encoder } : {}),
    ...(stats.encodeMs !== undefined ? { hostEncodeMs: stats.encodeMs } : {}),
    ...(stats.fps !== undefined ? { hostFps: stats.fps } : {}),
    ...(stats.limited ? { hostLimited: stats.limited } : {}),
  }));
}

/**
 * Source text of `sanitizeInboundVideoStats` as an evaluable expression, for
 * the authored native page which cannot import from this module. Self
 * containment is what makes this safe; keep the function free of module-scope
 * references.
 */
export function nativeStatsSanitizerSource(): string {
  return NATIVE_STATS_SANITIZER_SOURCE;
}

/**
 * A complete `async (peer) => snapshot` reader as source text, for the authored
 * native page. It embeds the same sanitizer, so the page and the browser peer
 * cannot drift into two different definitions of a bounded snapshot, and it
 * never rejects: an unreadable report reads as no measurement.
 */
export function nativeStatsReaderSource(): string {
  return `(async function readBoundedVideoStats(peer) {
  const sanitize = ${NATIVE_STATS_SANITIZER_SOURCE};
  const sanitizeAudio = ${NATIVE_AUDIO_STATS_SANITIZER_SOURCE};
  try {
    const report = await peer.getStats();
    return sanitize(report).concat(sanitizeAudio(report));
  } catch {
    return [];
  }
})`;
}

/** `tuneOpusAnswer` as an expression for the authored native page. */
export function nativeOpusAnswerSource(): string {
  return NATIVE_OPUS_ANSWER_SOURCE;
}

/** `separateAudioSyncGroup` as an expression for the authored native page. */
export function nativeAudioSyncSource(): string {
  return NATIVE_AUDIO_SYNC_SOURCE;
}

/** `joinSeparatedTracks` as an expression for the authored native page. */
export function nativeTrackJoinSource(): string {
  return NATIVE_TRACK_JOIN_SOURCE;
}

/** Flattens an RTCIceCandidate into the bounded wire shape. */
export function toStreamCandidate(candidate: RemotePeerCandidate): StreamSignal {
  return {
    kind: "candidate",
    candidate: candidate.candidate,
    ...(candidate.sdpMid != null ? { sdpMid: candidate.sdpMid } : {}),
    ...(candidate.sdpMLineIndex != null ? { sdpMLineIndex: candidate.sdpMLineIndex } : {}),
    ...(candidate.usernameFragment != null ? { usernameFragment: candidate.usernameFragment } : {}),
  };
}

/**
 * Tells the host this viewer keeps audio on its own sync group, so asking it to
 * show frames immediately helps. Earlier hosts ignore the line.
 */
export const SEPARATE_AUDIO_DECLARATION = "a=x-amble-separate-audio";

/**
 * Asks the sender for stereo Opus at a bitrate ceiling by rewriting the Opus
 * lines of the answer. The sender takes its stereo and bitrate limits from the
 * answer, not from its own offer (measured: an offer-only change leaves 32 kbps
 * mono-coded audio). Other codecs and sections are left as they are, and a
 * zero or negative ceiling returns the answer untouched. Self-contained so the
 * native page can embed it.
 */
export function tuneOpusAnswer(sdp: string, kbps: number): string {
  if (!(kbps > 0) || kbps > 510) return sdp;
  const lines = sdp.split("\r\n");
  const params = "stereo=1;sprop-stereo=1;maxaveragebitrate=" + Math.round(kbps * 1000);
  const opusRtpmap = (line: string) => /^a=rtpmap:(\d+) opus\/48000\/2$/i.exec(line)?.[1];
  const opus = new Set<string>();
  const hasFormat = new Set<string>();
  let inAudio = false;
  for (const line of lines) {
    if (line.startsWith("m=")) inAudio = line.startsWith("m=audio");
    const id = inAudio ? opusRtpmap(line) : undefined;
    if (id) opus.add(id);
    const fmtp = /^a=fmtp:(\d+) /.exec(line);
    if (fmtp?.[1]) hasFormat.add(fmtp[1]);
  }
  if (opus.size === 0) return sdp;
  const rewrite = (id: string, rest: string): string => {
    const kept = rest
      .split(";")
      .map((item) => item.trim())
      .filter((item) => item && !/^(?:stereo|sprop-stereo|maxaveragebitrate)=/i.test(item));
    return "a=fmtp:" + id + " " + kept.concat(params).join(";");
  };
  const out: string[] = [];
  inAudio = false;
  for (const line of lines) {
    if (line.startsWith("m=")) inAudio = line.startsWith("m=audio");
    const fmtp = inAudio ? /^a=fmtp:(\d+) (.*)$/.exec(line) : null;
    if (fmtp?.[1] && opus.has(fmtp[1])) {
      out.push(rewrite(fmtp[1], fmtp[2] ?? ""));
      continue;
    }
    out.push(line);
    const mapped = inAudio ? opusRtpmap(line) : undefined;
    // No format line yet: add one straight after the codec's own line.
    if (mapped && !hasFormat.has(mapped)) out.push("a=fmtp:" + mapped + " " + params);
  }
  return out.join("\r\n");
}

/**
 * Reduces a stats report to the inbound audio stream: codec family and
 * cumulative counters. Bounded and self-contained like
 * `sanitizeInboundVideoStats`, so the native page can embed it.
 */
export function sanitizeInboundAudioStats(report: RemoteStatsLike): RemoteInboundAudioStats[] {
  const entries: Array<readonly [string, unknown]> = [];
  const reportEntries = Array.isArray(report) ? report : report.entries();
  for (const entry of reportEntries) {
    entries.push(entry);
    if (entries.length === 128) break;
  }
  const MAX_COUNTER = 9007199254740991;
  const byId = new Map<string, Record<string, unknown>>();
  for (const entry of entries) {
    const value = entry[1];
    if (value && typeof value === "object") {
      const stat = value as Record<string, unknown>;
      byId.set(String(entry[0]), stat);
      if (typeof stat.id === "string" && stat.id.length <= 256) byId.set(stat.id, stat);
    }
  }
  const bounded = (value: unknown, max: number): number | undefined =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max
      ? value
      : undefined;
  const isInboundAudio = (stat: Record<string, unknown>): boolean =>
    stat.type === "inbound-rtp" &&
    (stat.kind === "audio" || stat.mediaType === "audio") &&
    stat.isRemote !== true;
  const streamKey = (stat: Record<string, unknown>): number => {
    let hash = 0;
    const key = String(stat.ssrc ?? stat.id ?? "");
    for (let index = 0; index < key.length && index < 256; index += 1)
      hash = (hash * 31 + key.charCodeAt(index)) | 0;
    return Math.abs(hash);
  };
  const codecFamily = (stat: Record<string, unknown>): "opus" | "other" | undefined => {
    const codec = typeof stat.codecId === "string" ? byId.get(stat.codecId) : undefined;
    const mime = typeof codec?.mimeType === "string" ? codec.mimeType.toLowerCase() : "";
    if (mime.length === 0 || mime.length > 256) return undefined;
    return mime === "audio/opus" ? "opus" : "other";
  };
  const sanitize = (stat: Record<string, unknown>): RemoteInboundAudioStats => {
    const sanitized: RemoteInboundAudioStats = {
      type: "inbound-rtp",
      kind: "audio",
      streamKey: streamKey(stat),
    };
    const codec = codecFamily(stat);
    if (codec) sanitized.codec = codec;
    const fields: Array<[string, unknown, number]> = [
      ["bytesReceived", stat.bytesReceived, MAX_COUNTER],
      ["packetsReceived", stat.packetsReceived, MAX_COUNTER],
      ["packetsLost", stat.packetsLost, MAX_COUNTER],
      ["jitter", stat.jitter, 2147483648],
    ];
    for (const field of fields) {
      const value = bounded(field[1], field[2]);
      if (value !== undefined) (sanitized as unknown as Record<string, unknown>)[field[0]] = value;
    }
    return sanitized;
  };
  const result: RemoteInboundAudioStats[] = [];
  for (const stat of new Set(byId.values())) {
    if (!isInboundAudio(stat)) continue;
    result.push(sanitize(stat));
    if (result.length === 2) break;
  }
  return result;
}

/**
 * Applies one host signal. An offer produces the answer to send back; a
 * candidate is added and produces nothing.
 */
export async function applyRemoteSignal(
  peer: RemotePeer,
  signal: StreamSignal,
  options?: { audioQuality?: RemoteAudioQuality },
): Promise<StreamSignal | null> {
  if (signal.kind === "offer") {
    await peer.setRemoteDescription({ type: "offer", sdp: signal.sdp });
    const answer = await peer.createAnswer();
    const created = peer.localDescription?.sdp ?? answer.sdp;
    if (!created) return null;
    const sdp = tuneOpusAnswer(created, remoteAudioKbps(options?.audioQuality));
    await peer.setLocalDescription({ type: "answer", sdp });
    if (separateAudioSyncGroup(signal.sdp) === signal.sdp) return { kind: "answer", sdp };
    return { kind: "answer", sdp: `${sdp}${SEPARATE_AUDIO_DECLARATION}\r\n` };
  }
  if (signal.kind === "candidate") {
    await peer.addIceCandidate({
      candidate: signal.candidate,
      ...(signal.sdpMid !== undefined ? { sdpMid: signal.sdpMid } : {}),
      ...(signal.sdpMLineIndex !== undefined ? { sdpMLineIndex: signal.sdpMLineIndex } : {}),
    });
  }
  return null;
}

/**
 * A receiver holds video back to stay in step with audio that shares its stream
 * id, and that wait also defeats a host's minimal playout delay. Giving audio
 * its own id in the offer this viewer applies keeps pictures on their own
 * schedule. The wire offer is unchanged, so older hosts and viewers are
 * unaffected. Self-contained so the native page can embed it.
 */
export function separateAudioSyncGroup(sdp: string): string {
  const sections = sdp.split(/(?=^m=)/m);
  const video = sections.find((section) => section.startsWith("m=video"));
  const shared = video ? /^a=(?:ssrc:\d+ )?msid:(\S+)/m.exec(video)?.[1] : undefined;
  if (!shared || shared === "-") return sdp;
  // A stream id is at most 64 characters.
  const separate = `${shared.slice(0, 58)}-audio`;
  return sections
    .map((section) =>
      section.startsWith("m=audio")
        ? section.replace(/^(a=(?:ssrc:\d+ )?msid:)(\S+)/gm, (line, prefix: string, id: string) =>
            id === shared ? prefix + separate : line,
          )
        : section,
    )
    .join("");
}

interface JoinableStream<Track> {
  addTrack(track: Track): void;
}

/**
 * Separate sync groups make the peer report two streams; playback still gets
 * one. Returns the picture's stream with every audio track on it, or the given
 * value while no picture has arrived. Self-contained for the native page.
 */
export function joinSeparatedTracks<
  Track extends { kind: string },
  Stream extends JoinableStream<Track>,
>(
  receivers: ReadonlyArray<{ track: Track }>,
  event: { track: Track; streams: readonly Stream[] },
  picture: Stream | null,
): Stream | null {
  if (event.track.kind !== "video") {
    // `addTrack` ignores a track the stream already holds.
    if (picture) picture.addTrack(event.track);
    return picture;
  }
  const stream = event.streams[0];
  if (!stream) return picture;
  for (const receiver of receivers)
    if (receiver.track.kind === "audio") stream.addTrack(receiver.track);
  return stream;
}

/**
 * LAN-direct peer by default; host-configured STUN/TURN servers are passed
 * through so media can traverse NAT when the operator provides them.
 */
export function createWebRtcPeer(
  iceServers: readonly StreamIceServer[] = [],
  options: { preferModernCodecs?: boolean } = {},
): RemotePeer | null {
  if (typeof RTCPeerConnection === "undefined") return null;
  const peer = new RTCPeerConnection({
    iceServers: iceServers.map((server) => ({
      urls: Array.isArray(server.urls) ? [...server.urls] : server.urls,
      ...(server.username !== undefined ? { username: server.username } : {}),
      ...(server.credential !== undefined ? { credential: server.credential } : {}),
    })),
  });
  let audioSeparated = false;
  let picture: MediaStream | null = null;
  let beforePicture = 0;
  let inputChannel: RTCDataChannel | null = null;
  let onInputProtected: ((value: boolean) => void) | null = null;
  let onElevated: ((message: ElevatedHostMessage) => void) | null = null;
  let hostStats: HostStats | null = null;
  let onGamepad: ((message: GamepadHostMessage) => void) | null = null;
  peer.ondatachannel = (event) => {
    if (event.channel.label !== DIRECT_INPUT_CHANNEL) return;
    inputChannel = event.channel;
    inputChannel.addEventListener("message", (message) => {
      const value = parseInputProtectedNotice(message.data);
      if (value !== null) onInputProtected?.(value);
      const elevated = parseElevatedHostMessage(message.data);
      if (elevated) onElevated?.(elevated);
      const stats = parseHostStats(message.data);
      if (stats) hostStats = stats;
      const gamepad = parseGamepadHostMessage(message.data);
      if (gamepad) onGamepad?.(gamepad);
    });
  };
  return {
    get hostStats() {
      return hostStats;
    },
    setInputProtectedHandler: (handler) => {
      onInputProtected = handler;
    },
    setElevatedHandler: (handler) => {
      onElevated = handler;
    },
    setGamepadHandler: (handler) => {
      onGamepad = handler;
    },
    sendGamepad: (data) => {
      if (inputChannel?.readyState !== "open") return false;
      try {
        inputChannel.send(data);
        return true;
      } catch {
        return false;
      }
    },
    sendElevated: (data) => {
      if (inputChannel?.readyState !== "open") return false;
      try {
        inputChannel.send(data);
        return true;
      } catch {
        return false;
      }
    },
    sendInput: (data) => {
      if (inputChannel?.readyState !== "open") return false;
      try {
        inputChannel.send(data);
        return true;
      } catch {
        return false;
      }
    },
    setRemoteDescription: (description) => {
      if (description.type !== "offer" || !description.sdp)
        return peer.setRemoteDescription(description);
      const sdp = separateAudioSyncGroup(description.sdp);
      audioSeparated = sdp !== description.sdp;
      return peer.setRemoteDescription({ type: "offer", sdp });
    },
    createAnswer: () => {
      // An optional preference must never stop the viewer from answering.
      try {
        const order = orderAnswerCodecs(
          RTCRtpReceiver.getCapabilities?.("video")?.codecs,
          offeredVideoFamilies(peer.remoteDescription?.sdp),
          options.preferModernCodecs === true,
        );
        const video = order
          ? peer.getTransceivers().find((item) => item.receiver.track.kind === "video")
          : undefined;
        if (order && video) video.setCodecPreferences(order);
      } catch {
        // Unsupported codec preferences retain the default negotiation.
      }
      return peer.createAnswer();
    },
    setLocalDescription: (description) => peer.setLocalDescription(description),
    addIceCandidate: (candidate) => peer.addIceCandidate(candidate),
    get localDescription() {
      return peer.localDescription;
    },
    setIceCandidateHandler: (handler) => {
      peer.onicecandidate = (event) => {
        // Browsers may report end-of-candidates as an object with an empty candidate string.
        // The wire protocol carries only actual candidates, not this marker.
        if (!event.candidate?.candidate) return;
        handler({ candidate: event.candidate });
      };
    },
    setTrackHandler: (handler) => {
      peer.ontrack = (event) => {
        if (!audioSeparated) {
          handler({ streams: event.streams });
          return;
        }
        picture = joinSeparatedTracks(peer.getReceivers(), event, picture);
        if (!picture) {
          beforePicture += 1;
          return;
        }
        // Each track is still reported once, including any that preceded the picture.
        for (; beforePicture >= 0; beforePicture -= 1) handler({ streams: [picture] });
        beforePicture = 0;
      };
    },
    setConnectionStateHandler: (handler) => {
      peer.onconnectionstatechange = () => {
        const state = peer.connectionState;
        handler(
          state === "connected" || state === "disconnected" || state === "failed" ? state : "other",
        );
      };
    },
    getStats: async () => {
      const report = await peer.getStats();
      return [
        ...withHostStats(sanitizeInboundVideoStats(report), hostStats),
        ...sanitizeInboundAudioStats(report),
      ];
    },
    close: () => peer.close(),
  };
}
