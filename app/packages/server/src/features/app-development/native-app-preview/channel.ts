import { randomUUID } from "node:crypto";
import {
  NativePreviewBindingSchema,
  NativePreviewRequestSchema,
  NativePreviewViewportSchema,
  NATIVE_PREVIEW_MAX_FRAME_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
  NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES,
  NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES,
  NATIVE_PREVIEW_FRAME_V3_VERSION,
  NATIVE_PREVIEW_IDLE_V4_VERSION,
  NATIVE_PREVIEW_MAX_FRAME_CHUNKS,
  type NativePreviewBinding,
} from "@getpaseo/protocol/native-preview";
import type { PreviewTarget } from "@getpaseo/protocol/client-preview";
import {
  createNativeInteractionSession,
  NativeInputRefused,
  type NativeInteractionFrame,
  type NativeInteractionSession,
  type NativeInteractionInput,
} from "./interaction.js";
import type {
  NativePreviewChannelAdapter,
  NativePreviewLease,
} from "../../mobile-viewer/client-preview/index.js";
import type { AndroidVideoAccessUnit } from "./android-video.js";
import type { NativeScreenSnapshot } from "./screen-elements.js";

export interface NativeEncodedVideoSource {
  stop(): void;
  done: Promise<void>;
}
/** Encoder limits a viewer's route asks for; a source may encode below them, never above. */
export interface NativeVideoQuality {
  maxBitrate: number;
  maxFps: number;
  /** Longest side of the encoded picture in pixels. */
  maxDimension: number;
}
export interface NativeEncodedVideoDelivery {
  signal: AbortSignal;
  quality?: NativeVideoQuality;
  deliver(unit: AndroidVideoAccessUnit, signal: AbortSignal): Promise<void>;
}

export interface NativePreviewResolvedTarget {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly targetId: string;
  readonly deviceId: string;
  readonly grantId: string;
  readonly grant: "view" | "control";
  readonly generation?: number;
  /** In-process existing runtime identity; never placed on the wire. */
  readonly inactivityOwner?: object;
  readonly viewport: Readonly<ReturnType<typeof NativePreviewViewportSchema.parse>>;
  readonly leaseSignal: AbortSignal;
  readonly authorize: (binding: NativePreviewBinding, operation: "input" | "frame") => boolean;
  /** Called only after a target-scoped input operation is accepted. */
  recordActivity?(): boolean;
  idleDeadline?(): number | undefined;
  /** This target's encoded video is offered to preview viewers, not only to local media. */
  readonly liveVideo?: boolean;
  /** The source may send the screen turned or scaled down, not only at the admitted size. */
  readonly scaledVideo?: boolean;
  startEncodedVideo?(
    input: NativeEncodedVideoDelivery & {
      session: NativeInteractionSession;
    },
  ): Promise<NativeEncodedVideoSource>;
  capture(input: {
    session: NativeInteractionSession;
    request: {
      sessionId: string;
      grantId: string;
      generation: number;
      sequence: number;
      width: number;
      height: number;
    };
  }): Promise<NativeInteractionFrame>;
  /** The screen's accessibility elements; absent where the platform cannot read them. */
  describe?(input: { session: NativeInteractionSession }): Promise<NativeScreenSnapshot>;
  input?(input: {
    session: NativeInteractionSession;
    envelope: {
      sessionId: string;
      grantId: string;
      generation: number;
      sequence: number;
      input: NativeInteractionInput;
    };
  }): Promise<void>;
  close?(): void;
}
export interface NativePreviewChannelDependencies {
  onInactivityChanged?(target: {
    workspaceId: string;
    targetId: string;
    inactivityOwner?: object;
  }): boolean | void;
  resolveAuthorizedTarget(input: {
    principalId: string;
    target: Readonly<PreviewTarget>;
    targetId: string;
    grant: "view" | "control";
    signal: AbortSignal;
  }): Promise<NativePreviewResolvedTarget>;
}
/** A local media consumer must use its own admitted lease and frame sequence. */
export interface NativePreviewVideoChannelAdapter extends NativePreviewChannelAdapter {
  /** Current authorized leases only; target authorization fences runtime replacement. */
  inactivityRoute?(target: {
    workspaceId: string;
    targetId: string;
    inactivityOwner?: object;
  }): "local" | "relay" | "unknown";
  startEncodedVideo?(
    input: NativeEncodedVideoDelivery & {
      lease: NativePreviewLease;
    },
  ): Promise<NativeEncodedVideoSource | null>;
  captureFrame(input: {
    lease: NativePreviewLease;
    sequence: number;
    width: number;
    height: number;
  }): Promise<NativeInteractionFrame>;
  /** Null when this preview cannot list its screen's elements. */
  describeScreen(input: { lease: NativePreviewLease }): Promise<NativeScreenSnapshot | null>;
}
/** A refusal is part of the answer; any other failure still ends the channel. */
async function refusalOf(
  operation: () => Promise<void>,
): Promise<{ refused?: NativeInputRefused["reason"] }> {
  try {
    await operation();
    return {};
  } catch (error) {
    if (!(error instanceof NativeInputRefused)) throw error;
    return { refused: error.reason };
  }
}
export class NativePreviewChannelDenied extends Error {
  /** `cause` stays inside the host; viewers only ever receive the code. */
  constructor(
    readonly code = "PREVIEW_ACCESS_DENIED",
    options?: { cause?: unknown },
  ) {
    super(code, options);
    this.name = "NativePreviewChannelDenied";
  }
}
function bytesOf(value: string | Uint8Array | ArrayBuffer): number {
  return typeof value === "string" ? Buffer.byteLength(value) : value.byteLength;
}
function parseResolvedViewport(
  resolved: NativePreviewResolvedTarget,
): ReturnType<typeof NativePreviewViewportSchema.parse> {
  try {
    return NativePreviewViewportSchema.parse(resolved.viewport);
  } catch {
    throw new NativePreviewChannelDenied("NATIVE_FRAME_INVALID");
  }
}

function matchesResolvedTarget(
  resolved: NativePreviewResolvedTarget,
  input: Parameters<NativePreviewChannelAdapter["open"]>[0],
): boolean {
  return (
    resolved.workspaceId === input.target.workspaceId &&
    resolved.targetId === input.targetId &&
    resolved.grant === input.grant &&
    !resolved.leaseSignal.aborted &&
    (resolved.generation ?? 1) === 1
  );
}
function matchesCapturedFrame(
  frame: NativeInteractionFrame,
  request: Parameters<NativePreviewResolvedTarget["capture"]>[0]["request"],
): boolean {
  return (
    frame.sessionId === request.sessionId &&
    frame.grantId === request.grantId &&
    frame.generation === request.generation &&
    frame.sequence === request.sequence &&
    frame.codec === "png"
  );
}
function framesEqual(previous: Uint8Array, next: Uint8Array): boolean {
  if (previous.byteLength !== next.byteLength) return false;
  for (let index = 0; index < previous.byteLength; index += 1) {
    if (previous[index] !== next[index]) return false;
  }
  return true;
}

interface AttachedLease {
  session: NativeInteractionSession;
  inactivityRoute: "local" | "relay" | "unknown";
  target: NativePreviewResolvedTarget;
  /** v3 negotiates 512 KiB records and unchanged-frame replies. */
  frameV3: boolean;
  idleV4: boolean;
  lastFrame: Uint8Array | null;
  lastKeepSequence: number;
  encodedVideoActive?: boolean;
}

function encodeFrameResponse(
  frame: NativeInteractionFrame,
  frameRequest: Parameters<NativePreviewResolvedTarget["capture"]>[0]["request"],
  attached: AttachedLease,
): Array<string | Uint8Array> {
  if (!matchesCapturedFrame(frame, frameRequest))
    throw new NativePreviewChannelDenied("NATIVE_FRAME_INVALID");
  if (frame.bytes.byteLength > NATIVE_PREVIEW_MAX_FRAME_BYTES)
    throw new NativePreviewChannelDenied("NATIVE_FRAME_TOO_LARGE");
  attached.session.assertAuthorized("frame");
  const frameBytes = frame.bytes instanceof Uint8Array ? frame.bytes : new Uint8Array(frame.bytes);
  if (frameBytes.byteLength < 1) throw new NativePreviewChannelDenied("NATIVE_FRAME_INVALID");
  if (!Number.isSafeInteger(frame.sequence) || frame.sequence > 0xffffffff)
    throw new NativePreviewChannelDenied("NATIVE_FRAME_INVALID");
  if (
    attached.frameV3 &&
    attached.lastFrame !== null &&
    framesEqual(attached.lastFrame, frameBytes)
  ) {
    // No chunks: the viewer keeps the frame it already displayed.
    return [
      JSON.stringify({
        type: "lyre.native.frame.same",
        sessionId: frame.sessionId,
        grantId: frame.grantId,
        generation: frame.generation,
        sequence: frame.sequence,
        width: frame.width,
        height: frame.height,
        codec: frame.codec,
      }),
    ];
  }
  const chunkBytes = attached.frameV3
    ? NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES
    : NATIVE_PREVIEW_FRAME_CHUNK_BYTES;
  const maxChunks = attached.frameV3
    ? Math.ceil(NATIVE_PREVIEW_MAX_FRAME_BYTES / NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES)
    : NATIVE_PREVIEW_MAX_FRAME_CHUNKS;
  const chunks: Uint8Array[] = [];
  const chunkCount = Math.ceil(frameBytes.byteLength / chunkBytes);
  for (let offset = 0; offset < frameBytes.byteLength; offset += chunkBytes) {
    const index = chunks.length;
    const payload = frameBytes.slice(offset, offset + chunkBytes);
    const record = new Uint8Array(NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES + payload.byteLength);
    const view = new DataView(record.buffer);
    record.set([0x4c, 0x59, 0x52, 0x46]);
    view.setUint32(4, frame.sequence);
    view.setUint32(8, index);
    view.setUint32(12, chunkCount);
    record.set(payload, NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES);
    chunks.push(record);
  }
  if (chunks.length > maxChunks) throw new NativePreviewChannelDenied("NATIVE_FRAME_TOO_LARGE");
  // Copy: the capture target may reuse its frame buffer on the next capture.
  attached.lastFrame = frameBytes.slice();
  return [
    JSON.stringify({
      type: "lyre.native.frame",
      sessionId: frame.sessionId,
      grantId: frame.grantId,
      generation: frame.generation,
      sequence: frame.sequence,
      width: frame.width,
      height: frame.height,
      codec: frame.codec,
      byteLength: frame.bytes.byteLength,
      chunkCount: chunks.length,
    }),
    ...chunks,
  ];
}

function snapshotResolvedTarget(
  resolved: NativePreviewResolvedTarget,
  input: Parameters<NativePreviewChannelAdapter["open"]>[0],
): NativePreviewResolvedTarget {
  let viewport: ReturnType<typeof NativePreviewViewportSchema.parse>;
  try {
    viewport = parseResolvedViewport(resolved);
  } catch (error) {
    try {
      resolved.close?.();
    } catch {
      /* fail closed */
    }
    throw error;
  }
  if (!matchesResolvedTarget(resolved, input)) {
    try {
      resolved.close?.();
    } catch {
      /* Denial must not expose cleanup details. */
    }
    throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
  }
  return {
    ...resolved,
    viewport: Object.freeze(viewport),
    authorize: resolved.authorize.bind(resolved),
    capture: resolved.capture.bind(resolved),
    input: resolved.input?.bind(resolved),
    startEncodedVideo: resolved.startEncodedVideo?.bind(resolved),
    close: resolved.close?.bind(resolved),
  };
}

function parseChannelRequest(
  raw: Parameters<NativePreviewChannelAdapter["message"]>[0]["raw"],
  session: NativeInteractionSession,
) {
  if (bytesOf(raw) > 16 * 1024) throw new NativePreviewChannelDenied("NATIVE_INPUT_INVALID");
  try {
    session.assertAuthorized("frame");
  } catch {
    throw new NativePreviewChannelDenied();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      typeof raw === "string"
        ? raw
        : Buffer.from(raw instanceof ArrayBuffer ? new Uint8Array(raw) : raw).toString("utf8"),
    );
  } catch {
    throw new NativePreviewChannelDenied("NATIVE_INPUT_INVALID");
  }
  const request = NativePreviewRequestSchema.safeParse(parsed);
  if (!request.success) throw new NativePreviewChannelDenied("NATIVE_INPUT_INVALID");
  if (
    request.data.sessionId !== session.binding.sessionId ||
    request.data.grantId !== session.binding.grantId ||
    request.data.generation !== session.generation
  )
    throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
  return request.data;
}

/** A source used only by local media is not offered to preview viewers. */
function offersVideo(
  target: Pick<NativePreviewResolvedTarget, "liveVideo" | "startEncodedVideo">,
): boolean {
  return Boolean(target.liveVideo && target.startEncodedVideo);
}

/**
 * A picture of the admitted screen: upright or turned, at full size or scaled down. Encoders
 * round sides to macroblock multiples, so the shape may be off by 3%.
 */
function scaledScreen(
  unit: { width: number; height: number },
  viewport: { width: number; height: number },
): boolean {
  const { width, height } = unit;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1)
    return false;
  const long = Math.max(viewport.width, viewport.height);
  const short = Math.min(viewport.width, viewport.height);
  if (Math.max(width, height) > long + 16 || Math.min(width, height) > short + 16) return false;
  const shape = Math.max(width, height) / Math.min(width, height);
  return Math.abs(shape - long / short) <= (long / short) * 0.03;
}

function invalidEncodedVideoUnit(
  unit: AndroidVideoAccessUnit,
  viewport: NativePreviewLease["viewport"],
  sequence: number,
  timestamp: number,
  scaled: boolean,
): boolean {
  return (
    !(scaled
      ? scaledScreen(unit, viewport)
      : unit.width === viewport.width && unit.height === viewport.height) ||
    unit.format !== "annex-b" ||
    unit.timestampOrigin !== "host-arrival" ||
    !(unit.bytes instanceof Uint8Array) ||
    unit.bytes.byteLength < 5 ||
    unit.bytes.byteLength > NATIVE_PREVIEW_MAX_FRAME_BYTES ||
    !Number.isSafeInteger(unit.sequence) ||
    unit.sequence <= sequence ||
    !Number.isSafeInteger(unit.timestampUs) ||
    unit.timestampUs <= timestamp ||
    !/^avc1\.[0-9a-f]{6}$/i.test(unit.codec) ||
    !Number.isSafeInteger(unit.configurationGeneration) ||
    unit.configurationGeneration < 1 ||
    typeof unit.keyframe !== "boolean" ||
    typeof unit.discontinuity !== "boolean"
  );
}

function closeResolvedTarget(resolved: Pick<NativePreviewResolvedTarget, "close">): void {
  try {
    resolved.close?.();
  } catch {
    /* fail closed */
  }
}

function transportInactivityRoute(
  transport: Parameters<NativePreviewChannelAdapter["open"]>[0]["transport"],
): "local" | "relay" | "unknown" {
  if (transport === "local" || transport === "direct") return "local";
  if (transport === "relay") return "relay";
  return "unknown";
}

export function createNativePreviewChannelAdapter(
  dependencies: NativePreviewChannelDependencies,
): NativePreviewVideoChannelAdapter {
  const resolveAuthorizedTarget = dependencies.resolveAuthorizedTarget.bind(dependencies);
  const leases = new Map<NativePreviewLease, AttachedLease>();
  return {
    inactivityRoute(target) {
      let relay = false;
      for (const attached of leases.values()) {
        if (
          attached.target.workspaceId !== target.workspaceId ||
          attached.target.targetId !== target.targetId ||
          (target.inactivityOwner && attached.target.inactivityOwner !== target.inactivityOwner) ||
          attached.session.signal.aborted
        )
          continue;
        try {
          attached.session.assertAuthorized("frame");
        } catch {
          continue;
        }
        if (attached.inactivityRoute === "local") return "local";
        relay ||= attached.inactivityRoute === "relay";
      }
      return relay ? "relay" : "unknown";
    },
    async startEncodedVideo({ lease, signal, deliver, quality }) {
      const attached = leases.get(lease);
      if (!attached || attached.session.signal.aborted || signal.aborted)
        throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
      attached.session.assertAuthorized("frame");
      if (!attached.target.startEncodedVideo) return null;
      if (attached.encodedVideoActive) throw new NativePreviewChannelDenied("NATIVE_PREVIEW_BUSY");
      attached.encodedVideoActive = true;
      const controller = new AbortController();
      const combined = AbortSignal.any([signal, attached.session.signal, controller.signal]);
      let source: NativeEncodedVideoSource | undefined;
      const stop = () => {
        controller.abort();
        source?.stop();
      };
      combined.addEventListener("abort", stop, { once: true });
      let sequence = -1,
        timestamp = -1;
      let delivering = false;
      const cleanup = () => {
        combined.removeEventListener("abort", stop);
        attached.encodedVideoActive = false;
      };
      try {
        source = await attached.target.startEncodedVideo({
          session: attached.session,
          signal: combined,
          ...(quality ? { quality } : {}),
          deliver: async (unit, producerSignal) => {
            attached.session.assertAuthorized("frame");
            if (combined.aborted || producerSignal.aborted)
              throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
            if (delivering) throw new NativePreviewChannelDenied("NATIVE_PREVIEW_BUSY");
            if (
              invalidEncodedVideoUnit(
                unit,
                lease.viewport,
                sequence,
                timestamp,
                attached.target.scaledVideo === true,
              )
            )
              throw new NativePreviewChannelDenied("NATIVE_FRAME_INVALID");
            sequence = unit.sequence;
            timestamp = unit.timestampUs;
            delivering = true;
            try {
              await deliver(unit, AbortSignal.any([combined, producerSignal]));
              attached.session.assertAuthorized("frame");
              if (combined.aborted || producerSignal.aborted)
                throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
            } finally {
              delivering = false;
            }
          },
        });
        attached.session.assertAuthorized("frame");
        if (combined.aborted) throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
        const done = source.done.finally(cleanup);
        // The caller observes done; register a rejection handler immediately as
        // a source can fail before its caller finishes opening the media session.
        void done.catch(() => {});
        return { stop, done };
      } catch (error) {
        stop();
        if (source) await source.done.catch(() => {});
        cleanup();
        throw error;
      }
    },
    async captureFrame({ lease, sequence, width, height }) {
      const attached = leases.get(lease);
      if (!attached || attached.session.signal.aborted)
        throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
      const request = NativePreviewRequestSchema.safeParse({
        type: "lyre.native.frame",
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: lease.generation,
        sequence,
        width,
        height,
      });
      if (!request.success) throw new NativePreviewChannelDenied("NATIVE_FRAME_INVALID");
      attached.session.assertAuthorized("frame");
      const frameRequest = {
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: lease.generation,
        sequence,
        width,
        height,
      };
      const frame = await attached.target.capture({
        session: attached.session,
        request: frameRequest,
      });
      attached.session.assertAuthorized("frame");
      if (!matchesCapturedFrame(frame, frameRequest))
        throw new NativePreviewChannelDenied("NATIVE_FRAME_INVALID");
      if (frame.bytes.byteLength < 1 || frame.bytes.byteLength > NATIVE_PREVIEW_MAX_FRAME_BYTES)
        throw new NativePreviewChannelDenied("NATIVE_FRAME_TOO_LARGE");
      return frame;
    },
    async describeScreen({ lease }) {
      const attached = leases.get(lease);
      if (!attached || attached.session.signal.aborted)
        throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
      attached.session.assertAuthorized("frame");
      if (!attached.target.describe) return null;
      const snapshot = await attached.target.describe({ session: attached.session });
      attached.session.assertAuthorized("frame");
      return snapshot;
    },
    async open(input) {
      input = { ...input, target: Object.freeze({ ...input.target }) };
      if (input.signal.aborted || leases.size >= 256) throw new NativePreviewChannelDenied();
      let resolved: NativePreviewResolvedTarget;
      try {
        resolved = await resolveAuthorizedTarget(input);
      } catch {
        throw new NativePreviewChannelDenied();
      }
      // Resolution yields: another authorized open may have filled the final slot.
      // Recheck immediately before synchronous lease registration.
      if (input.signal.aborted || leases.size >= 256) {
        closeResolvedTarget(resolved);
        throw new NativePreviewChannelDenied();
      }
      resolved = snapshotResolvedTarget(resolved, input);
      const viewport = resolved.viewport;
      const sessionId = randomUUID();
      const combined = new AbortController();
      const abort = () => combined.abort();
      input.signal.addEventListener("abort", abort, { once: true });
      resolved.leaseSignal.addEventListener("abort", abort, { once: true });
      if (input.signal.aborted || resolved.leaseSignal.aborted) {
        input.signal.removeEventListener("abort", abort);
        resolved.leaseSignal.removeEventListener("abort", abort);
        closeResolvedTarget(resolved);
        throw new NativePreviewChannelDenied();
      }
      const authorize = resolved.authorize.bind(resolved);
      const closeResolved = resolved.close?.bind(resolved);
      let registeredLease: NativePreviewLease | undefined;
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (registeredLease) {
          leases.delete(registeredLease);
          try {
            dependencies.onInactivityChanged?.(resolved);
          } catch {
            /* cleanup continues */
          }
        }
        input.signal.removeEventListener("abort", abort);
        resolved.leaseSignal.removeEventListener("abort", abort);
        try {
          closeResolved?.();
        } catch {
          /* fail closed */
        }
      };
      try {
        const session = createNativeInteractionSession({
          projectId: resolved.projectId,
          workspaceId: resolved.workspaceId,
          targetId: resolved.targetId,
          deviceId: resolved.deviceId,
          sessionId,
          grantId: resolved.grantId,
          grant: resolved.grant,
          leaseSignal: combined.signal,
          authorization: { authorize },
          onStop: cleanup,
        });
        const binding = NativePreviewBindingSchema.parse({
          projectId: resolved.projectId,
          workspaceId: resolved.workspaceId,
          targetId: resolved.targetId,
          deviceId: resolved.deviceId,
          sessionId,
          grantId: resolved.grantId,
          generation: session.generation,
          grant: resolved.grant,
        });
        const frameV3 =
          input.version === NATIVE_PREVIEW_FRAME_V3_VERSION ||
          input.version === NATIVE_PREVIEW_IDLE_V4_VERSION;
        const idleV4 = input.version === NATIVE_PREVIEW_IDLE_V4_VERSION;
        const lease = {
          ...binding,
          viewport,
          signal: session.signal,
          frameChunkRecordBytes: frameV3
            ? NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES
            : NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
          get idleDeadlineAt() {
            return resolved.idleDeadline?.();
          },
          idleV4,
          video: offersVideo(resolved),
          assertAuthorized: (operation: "input" | "frame") => session.assertAuthorized(operation),
          close: () => session.stop("NATIVE_SESSION_CLOSED"),
        } satisfies NativePreviewLease;
        if (cleaned || session.signal.aborted)
          throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
        registeredLease = lease;
        leases.set(lease, {
          session,
          inactivityRoute: transportInactivityRoute(input.transport),
          target: resolved,
          frameV3,
          idleV4,
          lastFrame: null,
          lastKeepSequence: -1,
        });
        if (combined.signal.aborted) {
          lease.close();
          throw new NativePreviewChannelDenied();
        }
        session.assertAuthorized("frame");
        if (dependencies.onInactivityChanged?.(resolved) === false) {
          lease.close();
          throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
        }
        return lease;
      } catch (error) {
        cleanup();
        if (error instanceof NativePreviewChannelDenied) throw error;
        throw new NativePreviewChannelDenied();
      }
    },
    async message({ lease, raw }) {
      const attached = leases.get(lease);
      if (!attached || attached.session.binding.grantId !== lease.grantId)
        throw new NativePreviewChannelDenied();
      const { session, target } = attached;
      const capture = target.capture.bind(target);
      const inputOperation = target.input?.bind(target);
      const request = { data: parseChannelRequest(raw, session) };
      try {
        if (request.data.type === "lyre.native.input") {
          if (!inputOperation) throw new NativePreviewChannelDenied("NATIVE_INPUT_DENIED");
          session.assertAuthorized("input");
          // A constant keeps the narrowed type inside the callback.
          const message = request.data;
          const outcome = await refusalOf(() =>
            inputOperation({
              session,
              envelope: {
                sessionId: message.sessionId,
                grantId: message.grantId,
                generation: message.generation,
                sequence: message.sequence,
                input: message.input,
              },
            }),
          );
          session.assertAuthorized("input");
          if (target.recordActivity?.() === false)
            throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
          return [
            JSON.stringify({
              type: "lyre.native.input.ack",
              sessionId: request.data.sessionId,
              grantId: request.data.grantId,
              generation: request.data.generation,
              sequence: request.data.sequence,
              ...outcome,
              ...(attached.idleV4 && target.idleDeadline?.()
                ? { idleDeadlineAt: target.idleDeadline() }
                : {}),
            }),
          ];
        }
        if (request.data.type === "lyre.native.keep-running") {
          if (!attached.idleV4) throw new NativePreviewChannelDenied("NATIVE_INPUT_DENIED");
          session.assertAuthorized("frame");
          if (request.data.sequence <= attached.lastKeepSequence)
            throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
          if (target.recordActivity?.() !== true)
            throw new NativePreviewChannelDenied("NATIVE_SESSION_STALE");
          session.assertAuthorized("frame");
          attached.lastKeepSequence = request.data.sequence;
          // v4 retains its numeric ack contract; zero means no inactivity deadline.
          const idleDeadlineAt = target.idleDeadline?.() ?? 0;
          return [
            JSON.stringify({
              type: "lyre.native.keep-running.ack",
              sessionId: request.data.sessionId,
              grantId: request.data.grantId,
              generation: request.data.generation,
              sequence: request.data.sequence,
              idleDeadlineAt,
            }),
          ];
        }
        const frameRequest = {
          sessionId: request.data.sessionId,
          grantId: request.data.grantId,
          generation: request.data.generation,
          sequence: request.data.sequence,
          width: request.data.width,
          height: request.data.height,
        };
        const frame = await capture({ session, request: frameRequest });
        return encodeFrameResponse(frame, frameRequest, attached);
      } catch (error) {
        if (error instanceof NativePreviewChannelDenied) throw error;
        throw new NativePreviewChannelDenied("PREVIEW_ACCESS_DENIED", { cause: error });
      }
    },
  };
}
