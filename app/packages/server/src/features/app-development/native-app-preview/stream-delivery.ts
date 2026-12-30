/**
 * Pushes one admitted viewer's live video over the preview channel it already holds (ADR-0431).
 * It opens no listener and grants nothing: every record is preceded by the same live
 * authorization a screenshot needs, and the encoded source stops with the lease.
 */
import {
  encodeNativePreviewStreamRecords,
  NATIVE_PREVIEW_STREAM_UNIT_HEADER_BYTES,
  NativePreviewStreamRequestSchema,
  type NativePreviewStreamRequest,
  type NativePreviewStreamState,
  type NativePreviewStreamUnit,
} from "@getpaseo/protocol/native-preview-stream";
import type { NativeEncodedVideoSource, NativeVideoQuality } from "./channel.js";
import type { AndroidVideoAccessUnit } from "./android-video-access-units.js";

/** The route the viewer's own connection took, as this host's ingress saw it. */
export type NativeStreamRoute = "local" | "lan" | "relay";

export interface NativeStreamProfile {
  quality: NativeVideoQuality;
  /** Lowest bitrate a congested route is reduced to. */
  minBitrate: number;
  /** Bytes sent and not yet acknowledged before the encoder is made to wait. */
  windowBytes: number;
  /** How long pictures are gathered into one message, while the viewer is or is not acting. */
  batchMs: number;
  idleBatchMs: number;
}

/**
 * A relayed viewer sends fewer, smaller messages than it does polling screenshots: at most
 * twelve a second while acting and four otherwise, and nothing while the screen is still.
 * The overlay shares the `lan` profile and is reduced by backlog when its path is slow.
 */
export const NATIVE_STREAM_PROFILES: Readonly<Record<NativeStreamRoute, NativeStreamProfile>> = {
  local: {
    quality: { maxBitrate: 12_000_000, maxFps: 60, maxDimension: 2560 },
    minBitrate: 2_000_000,
    windowBytes: 8 * 1024 * 1024,
    batchMs: 0,
    idleBatchMs: 0,
  },
  lan: {
    quality: { maxBitrate: 6_000_000, maxFps: 60, maxDimension: 1920 },
    minBitrate: 700_000,
    windowBytes: 2 * 1024 * 1024,
    batchMs: 0,
    idleBatchMs: 0,
  },
  relay: {
    quality: { maxBitrate: 900_000, maxFps: 20, maxDimension: 1280 },
    minBitrate: 300_000,
    windowBytes: 384 * 1024,
    batchMs: 80,
    idleBatchMs: 250,
  },
};

const INTERACTION_MS = 2_000;
const ADAPT_WINDOW_MS = 4_000;
/** A viewer that takes nothing for this long is gone or hidden; it can ask again. */
const STALL_MS = 15_000;

/** The parsed message when it is stream control; anything else belongs to the channel. */
export function nativeStreamRequest(raw: unknown): object | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    if (!raw.includes('"lyre.native.stream.')) return null;
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string" &&
    value.type.startsWith("lyre.native.stream.")
    ? value
    : null;
}

export interface NativeStreamSourceStart {
  signal: AbortSignal;
  quality: NativeVideoQuality;
  deliver(unit: AndroidVideoAccessUnit, signal: AbortSignal): Promise<void>;
}

export interface NativeStreamDeliveryOptions {
  binding: { sessionId: string; grantId: string; generation: number };
  route: NativeStreamRoute;
  /** Null when this preview cannot encode video. */
  start(input: NativeStreamSourceStart): Promise<NativeEncodedVideoSource | null>;
  /** Live authority. False ends the stream before anything more is sent. */
  authorized(): boolean;
  send(data: string | Uint8Array): void | Promise<void>;
  /** Called when authority was lost, so the owner closes the connection. */
  denied(): void;
  profiles?: Readonly<Record<NativeStreamRoute, NativeStreamProfile>>;
  now?: () => number;
}

export interface NativeStreamDelivery {
  /** Throws on a request that does not belong to this session. */
  request(raw: unknown): void;
  /** The viewer just touched or typed, so send pictures sooner. */
  interacted(): void;
  close(): void;
}

interface Stream {
  number: number;
  abort: AbortController;
  quality: NativeVideoQuality;
  source?: NativeEncodedVideoSource;
  batch: NativePreviewStreamUnit[];
  batchBytes: number;
  outstanding: number;
  timer?: ReturnType<typeof setTimeout>;
  sending: Promise<void>;
  wake?: () => void;
  blockedMs: number;
  windowStartedAt: number;
  restarting: boolean;
}

export function createNativeStreamDelivery(
  options: NativeStreamDeliveryOptions,
): NativeStreamDelivery {
  const profile = (options.profiles ?? NATIVE_STREAM_PROFILES)[options.route];
  const now = options.now ?? Date.now;
  let current: Stream | undefined;
  let interactedAt = 0;
  let lastNumber = -1;
  let closed = false;

  const state = (stream: number, value: NativePreviewStreamState["state"]) => {
    if (closed || !options.authorized()) return;
    const message: NativePreviewStreamState = {
      type: "lyre.native.stream.state",
      ...options.binding,
      stream,
      state: value,
    };
    void Promise.resolve(options.send(JSON.stringify(message))).catch(() => {});
  };

  const stop = (stream: Stream) => {
    if (current === stream) current = undefined;
    stream.abort.abort();
    clearTimeout(stream.timer);
    stream.batch = [];
    stream.source?.stop();
    stream.wake?.();
  };

  const end = (stream: Stream) => {
    if (current !== stream) return;
    stop(stream);
    state(stream.number, "ended");
  };

  const deny = () => {
    if (current) stop(current);
    options.denied();
  };

  const flush = (stream: Stream): Promise<void> => {
    clearTimeout(stream.timer);
    stream.timer = undefined;
    if (current !== stream || !stream.batch.length) return stream.sending;
    const units = stream.batch;
    stream.batch = [];
    stream.outstanding += stream.batchBytes;
    stream.batchBytes = 0;
    stream.sending = stream.sending.then(async () => {
      for (const record of encodeNativePreviewStreamRecords(stream.number, units)) {
        if (current !== stream) return;
        if (!options.authorized()) return deny();
        await options.send(record);
      }
      return undefined;
    });
    stream.sending = stream.sending.catch(() => end(stream));
    return stream.sending;
  };

  const waitForRoom = async (stream: Stream, signal: AbortSignal) => {
    if (stream.outstanding + stream.batchBytes <= profile.windowBytes) return;
    await flush(stream);
    const full = () =>
      current === stream && !signal.aborted && stream.outstanding > profile.windowBytes;
    const startedAt = now();
    const stalled = setTimeout(() => end(stream), STALL_MS);
    try {
      while (full()) {
        await new Promise<void>((resolve) => {
          const done = () => {
            signal.removeEventListener("abort", done);
            resolve();
          };
          stream.wake = done;
          signal.addEventListener("abort", done, { once: true });
        });
      }
    } finally {
      clearTimeout(stalled);
      stream.blockedMs += now() - startedAt;
    }
  };

  /** A route that keeps the encoder waiting gets a smaller picture rather than a growing delay. */
  const adapt = (stream: Stream) => {
    const elapsed = now() - stream.windowStartedAt;
    if (elapsed < ADAPT_WINDOW_MS || stream.restarting) return;
    const congested = stream.blockedMs > elapsed / 2;
    stream.blockedMs = 0;
    stream.windowStartedAt = now();
    if (!congested || stream.quality.maxBitrate <= profile.minBitrate) return;
    stream.restarting = true;
    stream.quality = {
      maxBitrate: Math.max(profile.minBitrate, Math.floor(stream.quality.maxBitrate / 2)),
      maxFps: Math.max(10, Math.floor(stream.quality.maxFps * 0.75)),
      maxDimension: Math.max(960, Math.floor(stream.quality.maxDimension * 0.75)),
    };
    const previous = stream.source;
    stream.source = undefined;
    // Outside this delivery call: the source waits for it before it can finish stopping.
    setImmediate(() => {
      previous?.stop();
      void (previous?.done ?? Promise.resolve()).catch(() => {}).then(() => run(stream));
    });
  };

  const deliver = async (stream: Stream, unit: AndroidVideoAccessUnit, signal: AbortSignal) => {
    if (current !== stream) throw new Error("NATIVE_SESSION_STALE");
    if (!options.authorized()) {
      deny();
      throw new Error("NATIVE_SESSION_STALE");
    }
    stream.batch.push({
      codec: unit.codec,
      keyframe: unit.keyframe,
      width: unit.width,
      height: unit.height,
      timestampUs: unit.timestampUs,
      // The source may reuse its buffer for the next picture.
      data: unit.bytes.slice(),
    });
    // Counted as the viewer acknowledges it: the picture and its record header.
    stream.batchBytes += unit.bytes.byteLength + NATIVE_PREVIEW_STREAM_UNIT_HEADER_BYTES;
    const delay = now() - interactedAt < INTERACTION_MS ? profile.batchMs : profile.idleBatchMs;
    if (delay === 0) void flush(stream);
    else stream.timer ??= setTimeout(() => void flush(stream), delay);
    await waitForRoom(stream, signal);
    adapt(stream);
  };

  const run = async (stream: Stream) => {
    if (current !== stream) return;
    let source: NativeEncodedVideoSource | null;
    try {
      source = await options.start({
        signal: stream.abort.signal,
        quality: stream.quality,
        deliver: (unit, signal) => deliver(stream, unit, signal),
      });
    } catch {
      end(stream);
      return;
    }
    if (current !== stream) {
      source?.stop();
      return;
    }
    if (!source) {
      stop(stream);
      state(stream.number, "unavailable");
      return;
    }
    stream.source = source;
    const replaced = () => stream.source !== source;
    if (!stream.restarting) state(stream.number, "started");
    stream.restarting = false;
    void source.done
      .catch(() => {})
      .then(async () => {
        if (replaced() || stream.restarting) return undefined;
        await flush(stream);
        end(stream);
        return undefined;
      });
  };

  return {
    interacted() {
      interactedAt = now();
      if (current?.timer) void flush(current);
    },
    request(raw) {
      const request: NativePreviewStreamRequest = NativePreviewStreamRequestSchema.parse(raw);
      if (
        request.sessionId !== options.binding.sessionId ||
        request.grantId !== options.binding.grantId ||
        request.generation !== options.binding.generation
      )
        throw new Error("NATIVE_SESSION_STALE");
      if (closed) return;
      if (request.type === "lyre.native.stream.start") {
        // Stream numbers only rise, so records of a stopped stream can never be taken for new ones.
        if (request.stream <= lastNumber) throw new Error("NATIVE_SESSION_STALE");
        lastNumber = request.stream;
        if (current) stop(current);
        const longest = request.maxDimension;
        current = {
          number: request.stream,
          abort: new AbortController(),
          quality: {
            ...profile.quality,
            maxDimension: Math.min(profile.quality.maxDimension, longest ?? Infinity),
          },
          batch: [],
          batchBytes: 0,
          outstanding: 0,
          sending: Promise.resolve(),
          blockedMs: 0,
          windowStartedAt: now(),
          restarting: false,
        };
        void run(current);
        return;
      }
      const stream = current;
      if (!stream || request.stream !== stream.number) return;
      if (request.type === "lyre.native.stream.stop") {
        stop(stream);
        return;
      }
      if (request.bytes > stream.outstanding) {
        end(stream);
        return;
      }
      stream.outstanding -= request.bytes;
      stream.wake?.();
    },
    close() {
      closed = true;
      if (current) stop(current);
    },
  };
}
