/**
 * Live H.264 from the leased emulator through scrcpy, as whole access units. The device is read
 * without waiting for the viewer: a viewer that falls behind loses the waiting pictures and
 * resumes at a key picture. A still screen sends nothing, which is not a failure.
 */
import { performance } from "node:perf_hooks";
import { h264ParseConfiguration } from "@yume-chan/scrcpy";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";
import type { AndroidScrcpyVideoOptions, AndroidScrcpyVideoSession } from "./android-scrcpy.js";
import type { AndroidInteractionTarget } from "./android-interaction.js";
import type { NativeInteractionSession } from "./interaction.js";
import type { AndroidVideoAccessUnit } from "./android-video-access-units.js";
import type { NativeVideoQuality } from "./channel.js";

const BIT_RATE = 4_000_000;
const MAX_BIT_RATE = 8_000_000;
const MAX_FPS = 60;
/** Waiting pictures before they are dropped: about a tenth of a second of motion. */
const MAX_PENDING_UNITS = 8;
const MAX_PENDING_BYTES = 2 * 1024 * 1024;
const GUARD_MS = 100;

/** The side scrcpy 3.3.3 gives the shorter edge when it scales the longer one to `long`. */
function scaledShort(long: number, screen: { long: number; short: number }): number {
  return (Math.floor((long * screen.short) / screen.long) + 4) & ~7;
}

/**
 * Encoder settings inside what the route asked for. Sides are multiples of eight, so for small
 * pictures the size steps down until the shape still matches the screen within 2%.
 */
export function androidScrcpyVideoOptions(
  viewport: { width: number; height: number },
  quality?: NativeVideoQuality,
): AndroidScrcpyVideoOptions {
  if (!quality) return { bitRate: BIT_RATE, maxFps: MAX_FPS, maxSize: 0 };
  const screen = {
    long: Math.max(viewport.width, viewport.height),
    short: Math.min(viewport.width, viewport.height),
  };
  let maxSize = 0;
  if (quality.maxDimension < screen.long) {
    const asked = Math.max(8, quality.maxDimension & ~7);
    maxSize = asked;
    const shape = screen.long / screen.short;
    for (let size = asked; size >= asked / 2 && size >= 8; size -= 8) {
      if (Math.abs(size / scaledShort(size, screen) - shape) > shape * 0.02) continue;
      maxSize = size;
      break;
    }
  }
  return {
    bitRate: Math.max(100_000, Math.min(MAX_BIT_RATE, Math.floor(quality.maxBitrate))),
    maxFps: Math.max(1, Math.min(MAX_FPS, Math.floor(quality.maxFps))),
    maxSize,
  };
}

interface Configuration {
  codec: string;
  width: number;
  height: number;
  bytes: Uint8Array;
}

function startsWithStartCode(bytes: Uint8Array): number {
  if (bytes[0] !== 0 || bytes[1] !== 0) return 0;
  if (bytes[2] === 1) return 3;
  return bytes[2] === 0 && bytes[3] === 1 ? 4 : 0;
}

function configuration(data: Uint8Array): Configuration {
  if (!startsWithStartCode(data) || data.byteLength > 64 * 1024)
    throw new Error("NATIVE_FRAME_INVALID");
  const parsed = h264ParseConfiguration(data);
  return {
    codec: `avc1.${[parsed.profileIndex, parsed.constraintSet, parsed.levelIndex]
      .map((value) => value.toString(16).padStart(2, "0"))
      .join("")}`,
    width: parsed.croppedWidth,
    height: parsed.croppedHeight,
    bytes: new Uint8Array(data),
  };
}

export async function startAndroidScrcpyVideo(input: {
  target: AndroidInteractionTarget;
  session: NativeInteractionSession;
  viewport: { width: number; height: number };
  quality?: NativeVideoQuality;
  open(options: AndroidScrcpyVideoOptions, signal: AbortSignal): Promise<AndroidScrcpyVideoSession>;
  deliver(unit: AndroidVideoAccessUnit, signal: AbortSignal): Promise<void>;
  nowMicros?: () => number;
}): Promise<{ stop(): void; done: Promise<void> }> {
  const { session, target } = input;
  const now = input.nowMicros ?? (() => performance.now() * 1000);
  const verifyOwnedTarget = target.verifyOwnedTarget.bind(target);
  const deliverUnit = input.deliver;
  if (!/^emulator-[0-9]{1,5}$/u.test(target.serial)) throw new Error("NATIVE_INPUT_INVALID");
  session.assertAuthorized("frame");
  if (!(await verifyOwnedTarget(session.signal))) throw new Error("PREVIEW_ACCESS_DENIED");
  session.assertAuthorized("frame");
  const controller = new AbortController();
  const signal = controller.signal;
  const source = await input.open(
    androidScrcpyVideoOptions(input.viewport, input.quality),
    session.signal,
  );
  const reader = source.packets.getReader();

  let failure: unknown = null;
  let pending: Omit<AndroidVideoAccessUnit, "sequence" | "timestampUs">[] = [];
  let pendingBytes = 0;
  let config: Configuration | undefined;
  let generation = 0;
  let needsKeyframe = true;
  let discontinuity = true;
  let needsReset = false;
  let ended = false;
  let wake = () => {};
  let cleanup: Promise<void> | undefined;
  const stop = () => {
    controller.abort();
    wake();
    cleanup ??= (async () => {
      await reader.cancel().catch(() => {});
      await source.close();
    })();
    void cleanup.catch(() => {});
  };
  const fail = (error: unknown) => {
    if (!signal.aborted) failure ??= error;
    stop();
  };
  const drop = () => {
    pending = [];
    pendingBytes = 0;
    needsKeyframe = true;
    discontinuity = true;
    needsReset = true;
  };
  const accept = (data: Uint8Array, keyframe: boolean) => {
    if (!config || !startsWithStartCode(data)) return;
    if (needsKeyframe && !keyframe) return;
    // A key picture carries its parameter sets, whether or not the encoder repeated them.
    const prefix = startsWithStartCode(data);
    const bytes =
      keyframe && (data[prefix]! & 31) !== 7
        ? new Uint8Array(Buffer.concat([config.bytes, data]))
        : new Uint8Array(data);
    if (bytes.byteLength > NATIVE_PREVIEW_MAX_FRAME_BYTES) return drop();
    if (
      pending.length >= MAX_PENDING_UNITS ||
      (pending.length && pendingBytes + bytes.byteLength > MAX_PENDING_BYTES)
    ) {
      drop();
      // A key picture that arrives now is itself the place to resume.
      if (!keyframe) return;
    }
    needsKeyframe = false;
    needsReset = false;
    pending.push({
      codec: config.codec,
      format: "annex-b",
      width: config.width,
      height: config.height,
      bytes,
      keyframe,
      timestampOrigin: "host-arrival",
      discontinuity,
      configurationGeneration: generation,
    });
    pendingBytes += bytes.byteLength;
    discontinuity = false;
    wake();
  };
  const read = async () => {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      if (value.type === "configuration") {
        const next = configuration(value.data);
        if (!config || !Buffer.from(config.bytes).equals(next.bytes)) {
          // Rotation or resize: what follows belongs to the new picture size.
          generation += 1;
          discontinuity = true;
          needsKeyframe = true;
        }
        config = next;
        continue;
      }
      accept(value.data, value.keyframe === true);
    }
    ended = true;
    wake();
  };

  let sequence = 0;
  let timestamp = -1;
  const deliver = async (unit: AndroidVideoAccessUnit) => {
    session.assertAuthorized("frame");
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(new Error("NATIVE_COMMAND_CANCELLED"));
      signal.addEventListener("abort", abort, { once: true });
      Promise.resolve()
        .then(() => {
          if (signal.aborted) throw new Error("NATIVE_COMMAND_CANCELLED");
          session.assertAuthorized("frame");
          return deliverUnit(unit, signal);
        })
        .then(resolve, reject)
        .finally(() => signal.removeEventListener("abort", abort));
      if (signal.aborted) abort();
    });
    session.assertAuthorized("frame");
  };
  const send = async () => {
    while (!signal.aborted) {
      const next = pending.shift();
      if (next) {
        pendingBytes -= next.bytes.byteLength;
        timestamp = Math.max(timestamp + 1, Math.floor(now()));
        await deliver({ ...next, sequence: sequence++, timestampUs: timestamp });
        continue;
      }
      if (ended) throw new Error("NATIVE_COMMAND_FAILED");
      // Asked only once the viewer is ready again, so a slow route cannot churn the encoder.
      if (needsReset) {
        needsReset = false;
        await source.resetVideo();
        continue;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
      wake = () => {};
    }
  };

  session.signal.addEventListener("abort", stop, { once: true });
  if (session.signal.aborted) stop();
  let checking = false;
  const guard = setInterval(() => {
    if (checking || signal.aborted) return;
    checking = true;
    void (async () => {
      session.assertAuthorized("frame");
      if (!(await verifyOwnedTarget(signal)) && !signal.aborted)
        throw new Error("PREVIEW_ACCESS_DENIED");
    })()
      .catch(() => {
        if (signal.aborted && !session.signal.aborted) return;
        failure = new Error("PREVIEW_ACCESS_DENIED");
        stop();
        // Losing the emulator ends the whole preview; a lost video stream alone does not.
        session.stop("NATIVE_AUTHORIZATION_REVOKED");
      })
      .finally(() => {
        checking = false;
      });
  }, GUARD_MS);
  guard.unref();

  const done = (async () => {
    try {
      const reading = read().catch(fail);
      await send().catch(fail);
      stop();
      await reading;
    } finally {
      clearInterval(guard);
      session.signal.removeEventListener("abort", stop);
      stop();
      pending = [];
      try {
        await cleanup;
      } catch {
        failure = new Error("NATIVE_COMMAND_CLEANUP_FAILED");
      }
    }
    if (failure) throw failure;
  })();
  return { stop, done };
}
