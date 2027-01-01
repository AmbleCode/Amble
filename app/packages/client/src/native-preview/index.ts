import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { createNativeVideoControl, type NativeSimulatorVideoControl } from "./video.js";
import { createNativeStreamDemux, type NativeSimulatorStreamControl } from "./stream.js";
export type {
  NativePreviewStreamUnit,
  NativeSimulatorStreamControl,
  NativeSimulatorStreamListener,
} from "./stream.js";
import {
  diagnoseNativePreview,
  diagnoseNativePreviewAsync,
  observeNativePreviewResponse,
  type NativePreviewDiagnosticObserver,
} from "./diagnostics.js";
export {
  diagnoseNativePreview,
  diagnoseNativePreviewAsync,
  nativePreviewBrowserOperation,
  type NativePreviewDiagnostic,
  type NativePreviewDiagnosticObserver,
} from "./diagnostics.js";
import { NativeVideoResponseSchema } from "@getpaseo/protocol/native-preview-video";
import {
  NativePreviewBindingSchema,
  NativePreviewFrameSameSchema,
  NativePreviewFrameSchema,
  NativePreviewInputAckSchema,
  NativePreviewInputAckV4Schema,
  NativePreviewKeepRunningAckSchema,
  NativePreviewOpenedAnySchema,
  NativePreviewIdleStatusSchema,
  NATIVE_PREVIEW_CHANNEL_VERSION,
  NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
  NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES,
  NATIVE_PREVIEW_FRAME_V3_VERSION,
  NATIVE_PREVIEW_IDLE_V4_VERSION,
  NATIVE_PREVIEW_VIDEO_VERSION,
  NativePreviewOpenV5Schema,
  type NativePreviewOpenV5,
  NATIVE_PREVIEW_MAX_FRAME_BYTES,
  NATIVE_PREVIEW_MAX_FRAME_CHUNKS,
  NativePreviewInputSchema,
  NativePreviewOpenSchema,
  NativePreviewOpenV3Schema,
  NativePreviewOpenV4Schema,
  NativePreviewViewportSchema,
  type NativePreviewOpen,
  type NativePreviewOpenV3,
  type NativePreviewOpenV4,
} from "@getpaseo/protocol/native-preview";
import {
  PreviewDenialSchema,
  PreviewOfferSchema,
  type PreviewOffer,
} from "@getpaseo/protocol/client-preview";
export interface NativeSimulatorTransport {
  send(data: string | ArrayBuffer): Promise<void>;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: (code: number) => void): () => void;
  close(): void;
}

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_INPUT_BYTES = 16 * 1024;
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

interface FrameChunkLimits {
  recordBytes: number;
  chunkBytes: number;
  /** v3 hosts may answer with `lyre.native.frame.same` instead of chunks. */
  sameFrames: boolean;
}
const V2_FRAME_LIMITS: FrameChunkLimits = {
  recordBytes: NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
  chunkBytes: NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES - NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES,
  sameFrames: false,
};
const V3_FRAME_LIMITS: FrameChunkLimits = {
  recordBytes: NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES,
  chunkBytes: NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES - NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES,
  sameFrames: true,
};
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function isSameFrameResponse(value: unknown): value is { same: true } {
  return isRecord(value) && value.same === true;
}

export interface NativeSimulatorChannelOptions {
  offer: PreviewOffer;
  credential: string;
  target: { workspaceId: string; scriptName: string };
  targetId: string;
  grant: "view" | "control";
  expectedProjectId: string;
  remote?: boolean;
  /** v3 requires a host that advertises `features.nativePreviewFrames`; default v2. */
  frameFlow?: "v2" | "v3" | "v4";
  /** Only set after an explicit host capability or new-enrollment advertisement. */
  includeIdleSettings?: boolean;
  signal?: AbortSignal;
  openChannel: (offer: PreviewOffer, signal?: AbortSignal) => Promise<NativeSimulatorTransport>;
  deadlineMs?: number;
  /**
   * Ask for live video (ADR-0431). A host that predates it refuses the newer open, and the
   * same target, grant and credential are then opened as before with screenshots only.
   */
  liveVideo?: boolean;
  /** Experimental opt-in; never enabled solely by ordinary pairing. */
  enableVideo?: boolean;
  /** Optional local fixed-stage observation; never carries authority or content. */
  observe?: NativePreviewDiagnosticObserver;
}

export interface NativeSimulatorChannel {
  readonly binding: Readonly<ReturnType<typeof NativePreviewBindingSchema.parse>>;
  readonly viewport: Readonly<ReturnType<typeof NativePreviewViewportSchema.parse>>;
  readonly idleDeadlineAt?: number;
  readonly idleSettings?: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings;
  idleStatus?(): Promise<{
    idleSettings: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings;
    idleDeadlineAt?: number;
  }>;
  capture(input: { width: number; height: number }): Promise<Uint8Array>;
  input(input: Record<string, unknown>): Promise<void>;
  keepRunning?(): Promise<number>;
  readonly video?: NativeSimulatorVideoControl;
  /** Present only when the host can produce live video for this target. */
  readonly stream?: NativeSimulatorStreamControl;
  close(): void;
}

const REFUSED_INPUT_CODES = {
  "text-unsupported": "NATIVE_TEXT_UNSUPPORTED",
  "text-too-long": "NATIVE_TEXT_TOO_LONG",
  "text-no-field": "NATIVE_TEXT_NO_FIELD",
} as const;

export class NativeSimulatorChannelError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "NativeSimulatorChannelError";
  }
}

function bytesOf(value: string | ArrayBuffer): number {
  return typeof value === "string" ? new TextEncoder().encode(value).byteLength : value.byteLength;
}
function asBytes(value: ArrayBuffer): Uint8Array {
  return new Uint8Array(value);
}
function pngDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.byteLength < 33 || !PNG_SIGNATURE.every((value, index) => bytes[index] === value))
    throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || String.fromCharCode(...bytes.slice(12, 16)) !== "IHDR")
    throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
function assertCaptureDimensions(input: { width: number; height: number }): void {
  if (
    !Number.isSafeInteger(input.width) ||
    !Number.isSafeInteger(input.height) ||
    input.width < 1 ||
    input.width > 7680 ||
    input.height < 1 ||
    input.height > 4320
  )
    throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
}
function validateDeadline(deadlineMs: number): void {
  if (!Number.isSafeInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > 60_000)
    throw new NativeSimulatorChannelError("PREVIEW_RESPONSE_LIMIT_INVALID");
}
type Admission =
  | NativePreviewOpen
  | NativePreviewOpenV3
  | NativePreviewOpenV4
  | NativePreviewOpenV5;

function parseAdmission(
  options: NativeSimulatorChannelOptions,
  liveVideo: boolean,
): {
  admission: Admission;
  pinnedOffer: PreviewOffer;
} {
  try {
    const frameV3 = !liveVideo && options.frameFlow === "v3";
    const idleV4 = !liveVideo && options.frameFlow === "v4";
    const base = {
      type: "lyre.native.open" as const,
      version: idleV4
        ? NATIVE_PREVIEW_IDLE_V4_VERSION
        : frameV3
          ? NATIVE_PREVIEW_FRAME_V3_VERSION
          : NATIVE_PREVIEW_CHANNEL_VERSION,
      credential: options.credential,
      target: options.target,
      targetId: options.targetId,
      grant: options.grant,
      ...(idleV4 && options.includeIdleSettings ? { includeIdleSettings: true as const } : {}),
      ...(options.remote ? { remote: options.target } : {}),
    };
    let admission: Admission;
    if (liveVideo)
      admission = NativePreviewOpenV5Schema.parse({
        ...base,
        version: NATIVE_PREVIEW_VIDEO_VERSION,
      });
    else if (idleV4) admission = NativePreviewOpenV4Schema.parse(base);
    else if (frameV3) admission = NativePreviewOpenV3Schema.parse(base);
    else admission = NativePreviewOpenSchema.parse(base);
    const pinnedOffer = PreviewOfferSchema.parse(options.offer);
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/u.test(options.expectedProjectId)) throw new Error();
    return { admission, pinnedOffer };
  } catch {
    throw new NativeSimulatorChannelError("PREVIEW_ACCESS_DENIED");
  }
}
function parseFramePair(raw: unknown): {
  metadata: ReturnType<typeof NativePreviewFrameSchema.parse>;
  binary: ArrayBuffer;
} {
  if (!raw || typeof raw !== "object" || !("metadata" in raw) || !("binary" in raw))
    throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
  let metadata;
  try {
    metadata = NativePreviewFrameSchema.parse(raw.metadata);
  } catch {
    throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
  }
  const binary = raw.binary;
  if (!(binary instanceof ArrayBuffer) || binary.byteLength > NATIVE_PREVIEW_MAX_FRAME_BYTES)
    throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
  return { metadata, binary };
}
function consumeFrameChunk(
  data: ArrayBuffer,
  metadata: ReturnType<typeof NativePreviewFrameSchema.parse>,
  chunks: ArrayBuffer[],
  totalBytes: number,
  limits: FrameChunkLimits,
): { totalBytes: number; binary?: ArrayBuffer } {
  if (
    data.byteLength < NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES ||
    data.byteLength > limits.recordBytes ||
    chunks.length >= metadata.chunkCount
  )
    throw new Error();
  const view = new DataView(data);
  if (
    view.getUint32(0) !== 0x4c595246 ||
    view.getUint32(4) !== metadata.sequence ||
    view.getUint32(8) !== chunks.length ||
    view.getUint32(12) !== metadata.chunkCount
  )
    throw new Error();
  const chunkPayload = data.slice(NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES);
  if (
    (chunks.length < metadata.chunkCount - 1 && chunkPayload.byteLength !== limits.chunkBytes) ||
    chunkPayload.byteLength < 1
  )
    throw new Error();
  chunks.push(chunkPayload);
  const nextTotal = totalBytes + chunkPayload.byteLength;
  if (nextTotal > NATIVE_PREVIEW_MAX_FRAME_BYTES) throw new Error();
  if (chunks.length !== metadata.chunkCount) return { totalBytes: nextTotal };
  if (nextTotal !== metadata.byteLength) throw new Error();
  const binary = new Uint8Array(nextTotal);
  let offset = 0;
  for (const chunk of chunks) {
    binary.set(new Uint8Array(chunk), offset);
    offset += chunk.byteLength;
  }
  return { totalBytes: nextTotal, binary: binary.buffer };
}

interface FrameMetadataBinding {
  sessionId: string;
  grantId: string;
  generation: number;
  sequence: number;
  width: number;
  height: number;
  codec: "png";
}

function isFrameSide(value: number, limit: number): boolean {
  return Number.isSafeInteger(value) && value >= 1 && value <= limit;
}

function assertFrameMetadata(
  metadata: FrameMetadataBinding,
  expected: {
    sessionId: string;
    grantId: string;
    generation: number;
    sequence: number;
    width: number;
    height: number;
  },
): void {
  if (
    metadata.sessionId !== expected.sessionId ||
    metadata.grantId !== expected.grantId ||
    metadata.generation !== expected.generation ||
    metadata.sequence !== expected.sequence ||
    // The screen's real size may differ from the request; the PNG is checked against it.
    !isFrameSide(metadata.width, 7680) ||
    !isFrameSide(metadata.height, 4320) ||
    metadata.codec !== "png"
  )
    throw new Error();
}

export async function createNativeSimulatorChannel(
  options: NativeSimulatorChannelOptions,
): Promise<NativeSimulatorChannel> {
  if (options.liveVideo) {
    try {
      return await openSimulatorChannel(options, true);
    } catch (error) {
      // An unreachable host is not an old host; only a refused open is retried without video.
      const code = error instanceof NativeSimulatorChannelError ? error.code : "";
      const refused = code === "PREVIEW_PAIRING_REFUSED" || code === "PREVIEW_PAID_REQUIRED";
      if (options.signal?.aborted || refused) throw error;
      if (code === "TRANSPORT_UNREACHABLE")
        throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
    }
  }
  return openSimulatorChannel(options, false);
}

/** A video open that also carries the v4 records and idle notice; only this computer's does. */
function localVideoOpen(parsed: ReturnType<typeof NativePreviewOpenedAnySchema.parse>): boolean {
  return (
    parsed.version === NATIVE_PREVIEW_VIDEO_VERSION && parsed.frameChunkRecordBytes !== undefined
  );
}

/** Only a v4 open, or this computer's video open, carries the idle policy. */
function admittedIdle(
  parsed: ReturnType<typeof NativePreviewOpenedAnySchema.parse>,
  options: NativeSimulatorChannelOptions,
) {
  if (localVideoOpen(parsed) && parsed.version === NATIVE_PREVIEW_VIDEO_VERSION)
    return { idleV4: true, idleSettings: undefined, idleDeadlineAt: parsed.idleDeadlineAt };
  if (parsed.version !== NATIVE_PREVIEW_IDLE_V4_VERSION)
    return { idleV4: false, idleSettings: undefined, idleDeadlineAt: undefined };
  return {
    idleV4: true,
    idleSettings: options.includeIdleSettings ? parsed.idleSettings : undefined,
    idleDeadlineAt: parsed.idleDeadlineAt,
  };
}

/** True when the host offered video for this target and the demultiplexer now serves it. */
function bindStream(
  parsed: ReturnType<typeof NativePreviewOpenedAnySchema.parse>,
  demux: ReturnType<typeof createNativeStreamDemux> | undefined,
  binding: NativeSimulatorChannel["binding"],
): boolean {
  if (parsed.version !== NATIVE_PREVIEW_VIDEO_VERSION || !parsed.video || !demux) return false;
  demux.bind(binding);
  return true;
}

/** A video open names an unreachable host apart, so it is not mistaken for an old one. */
async function connectTransport(
  options: NativeSimulatorChannelOptions,
  offer: PreviewOffer,
  liveVideo: boolean,
): Promise<NativeSimulatorTransport> {
  const open = options.openChannel;
  try {
    return await diagnoseNativePreviewAsync(options.observe, "transport-connect", () =>
      open(offer, options.signal),
    );
  } catch {
    throw new NativeSimulatorChannelError(
      liveVideo ? "TRANSPORT_UNREACHABLE" : "PREVIEW_DISCONNECTED",
    );
  }
}

/** A viewer has to tell "this route needs a paid plan" from a revoked or wrong grant. */
function refusePaidDenial(response: unknown): void {
  const denied = PreviewDenialSchema.safeParse(response);
  if (denied.success && denied.data.code === "PREVIEW_PAID_REQUIRED")
    throw new NativeSimulatorChannelError(denied.data.code);
}
async function openSimulatorChannel(
  options: NativeSimulatorChannelOptions,
  liveVideo: boolean,
): Promise<NativeSimulatorChannel> {
  const { targetId, grant, expectedProjectId, signal, deadlineMs = REQUEST_TIMEOUT_MS } = options;
  const { admission, pinnedOffer } = diagnoseNativePreview(
    options.observe,
    "admission-parse",
    () => {
      validateDeadline(deadlineMs);
      if (signal?.aborted) throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
      return parseAdmission(options, liveVideo);
    },
  );
  const snapshotTarget = Object.freeze({ ...admission.target });
  let channel = await connectTransport(options, pinnedOffer, liveVideo);
  const demux = liveVideo ? createNativeStreamDemux(channel) : undefined;
  channel = demux?.transport ?? channel;
  if (signal?.aborted) {
    channel.close();
    throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
  }
  let closed = false;
  let videoDispose = () => {};
  let active = false;
  let videoQueue: Promise<unknown> = Promise.resolve();
  let queuedVideo = 0;
  let offLifetimeClose = () => {};
  let cancelPending: ((error: NativeSimulatorChannelError) => void) | undefined;
  const bindPending = (cancel?: (error: NativeSimulatorChannelError) => void) => {
    cancelPending = cancel;
  };
  const abort = () => close();
  signal?.addEventListener("abort", abort, { once: true });
  function close(): void {
    if (closed) return;
    closed = true;
    demux?.dispose();
    videoDispose();
    signal?.removeEventListener("abort", abort);
    offLifetimeClose();
    cancelPending?.(new NativeSimulatorChannelError("PREVIEW_DISCONNECTED"));
    try {
      channel.close();
    } catch {
      /* The client is already closed. */
    }
  }
  offLifetimeClose = channel.closed(close);
  let binding: ReturnType<typeof NativePreviewBindingSchema.parse>;
  let viewport: ReturnType<typeof NativePreviewViewportSchema.parse>;
  let frameLimits: FrameChunkLimits = V2_FRAME_LIMITS;
  let idleDeadlineAt: number | undefined;
  let idleSettings: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings | undefined;
  let idleV4 = false;
  let streaming = false;
  try {
    const opened = await diagnoseNativePreviewAsync(options.observe, "native-open-response", () =>
      request(channel, admission, deadlineMs, undefined, close, bindPending),
    );
    if (closed || signal?.aborted) throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
    observeNativePreviewResponse(options.observe, opened);
    refusePaidDenial(opened);
    const validated = diagnoseNativePreview(options.observe, "native-binding", () => {
      const parsed = NativePreviewOpenedAnySchema.parse(opened);
      const admittedBinding = Object.freeze(NativePreviewBindingSchema.parse(parsed.binding));
      const admittedViewport = Object.freeze(NativePreviewViewportSchema.parse(parsed.viewport));
      if (
        admittedBinding.workspaceId !== snapshotTarget.workspaceId ||
        admittedBinding.targetId !== targetId ||
        admittedBinding.grant !== grant ||
        admittedBinding.projectId !== expectedProjectId
      )
        throw new NativeSimulatorChannelError("PREVIEW_ACCESS_DENIED");
      return { binding: admittedBinding, parsed, viewport: admittedViewport };
    });
    binding = validated.binding;
    viewport = validated.viewport;
    const parsed = validated.parsed;
    ({ idleV4, idleSettings, idleDeadlineAt } = admittedIdle(parsed, options));
    streaming = bindStream(parsed, demux, binding);
    // Retain the flow accepted by the host, including a v3-to-v2 downgrade.
    frameLimits =
      validated.parsed.version === NATIVE_PREVIEW_FRAME_V3_VERSION || idleV4
        ? V3_FRAME_LIMITS
        : V2_FRAME_LIMITS;
  } catch (error) {
    close();
    if (error instanceof NativeSimulatorChannelError) throw error;
    throw new NativeSimulatorChannelError("PREVIEW_ACCESS_DENIED");
  }

  async function sendRequest(payload: unknown, kind: "frame" | "input"): Promise<unknown> {
    if (closed) throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
    if (active) throw new NativeSimulatorChannelError("NATIVE_CHANNEL_BUSY");
    active = true;
    try {
      const response = await request(channel, payload, deadlineMs, kind, close, bindPending);
      if (closed) throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
      return response;
    } finally {
      active = false;
    }
  }

  let frameSequence = 0;
  let inputSequence = 0;
  let keepSequence = 0;
  let idleStatusSequence = 0;
  let lastFrame: Uint8Array | null = null;
  const video = options.enableVideo
    ? createNativeVideoControl({
        transport: channel,
        binding,
        deadlineMs,
        async exclusive(task) {
          if (queuedVideo >= 32) throw new NativeSimulatorChannelError("NATIVE_CHANNEL_BUSY");
          queuedVideo++;
          const run = videoQueue.then(() => {
            if (closed) throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
            return task();
          });
          videoQueue = run.catch(() => {});
          try {
            return await run;
          } finally {
            queuedVideo--;
          }
        },
      })
    : undefined;
  videoDispose = () => video?.dispose();
  return {
    ...(video ? { video: video.control } : {}),
    ...(streaming ? { stream: demux!.control } : {}),
    get binding() {
      return binding;
    },
    get viewport() {
      return viewport;
    },
    get idleDeadlineAt() {
      return idleDeadlineAt;
    },
    get idleSettings() {
      return idleSettings;
    },
    ...(idleSettings
      ? {
          async idleStatus() {
            const sequence = idleStatusSequence++;
            let reply: ReturnType<typeof NativePreviewIdleStatusSchema.parse>;
            try {
              reply = NativePreviewIdleStatusSchema.parse(
                await sendRequest(
                  {
                    type: "lyre.native.idle-status",
                    sessionId: binding.sessionId,
                    grantId: binding.grantId,
                    generation: binding.generation,
                    sequence,
                  },
                  "input",
                ),
              );
            } catch (error) {
              if (!(error instanceof Error && error.message === "NATIVE_CHANNEL_BUSY")) close();
              throw error;
            }
            if (
              reply.sessionId !== binding.sessionId ||
              reply.grantId !== binding.grantId ||
              reply.generation !== binding.generation ||
              reply.sequence !== sequence
            ) {
              close();
              throw new NativeSimulatorChannelError("NATIVE_SESSION_STALE");
            }
            idleSettings = reply.idleSettings;
            idleDeadlineAt = reply.idleDeadlineAt;
            return { idleSettings, idleDeadlineAt };
          },
        }
      : {}),
    async capture(input) {
      if (closed) throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
      input = { ...input };
      assertCaptureDimensions(input);
      if (active) throw new NativeSimulatorChannelError("NATIVE_CHANNEL_BUSY");
      if (!Number.isSafeInteger(frameSequence)) {
        close();
        throw new NativeSimulatorChannelError("NATIVE_SESSION_STALE");
      }
      active = true;
      try {
        const sequence = frameSequence++;
        const raw = await request(
          channel,
          {
            type: "lyre.native.frame",
            sessionId: binding.sessionId,
            grantId: binding.grantId,
            generation: binding.generation,
            sequence,
            width: input.width,
            height: input.height,
          },
          deadlineMs,
          "frame-pair",
          close,
          bindPending,
          {
            sessionId: binding.sessionId,
            grantId: binding.grantId,
            generation: binding.generation,
            sequence,
            width: input.width,
            height: input.height,
          },
          frameLimits,
        );
        if (closed) throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
        if (isSameFrameResponse(raw)) {
          if (!lastFrame) throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
          return lastFrame;
        }
        const pair = parseFramePair(raw);
        const metadata = pair.metadata;
        assertFrameMetadata(metadata, {
          sessionId: binding.sessionId,
          grantId: binding.grantId,
          generation: binding.generation,
          sequence,
          width: input.width,
          height: input.height,
        });
        const bytes = asBytes(pair.binary);
        let dimensions;
        try {
          dimensions = pngDimensions(bytes);
        } catch (error) {
          close();
          throw error;
        }
        if (dimensions.width !== metadata.width || dimensions.height !== metadata.height)
          throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
        lastFrame = bytes;
        return bytes;
      } catch (error) {
        close();
        if (error instanceof NativeSimulatorChannelError) throw error;
        throw new NativeSimulatorChannelError("NATIVE_FRAME_INVALID");
      } finally {
        active = false;
      }
    },
    async input(value) {
      if (closed || grant !== "control")
        throw new NativeSimulatorChannelError("NATIVE_INPUT_DENIED");
      if (active) throw new NativeSimulatorChannelError("NATIVE_CHANNEL_BUSY");
      if (!Number.isSafeInteger(inputSequence)) {
        close();
        throw new NativeSimulatorChannelError("NATIVE_SESSION_STALE");
      }
      const parsedInput = NativePreviewInputSchema.safeParse(value);
      if (!parsedInput.success) throw new NativeSimulatorChannelError("NATIVE_INPUT_INVALID");
      const payload = {
        type: "lyre.native.input",
        sessionId: binding.sessionId,
        grantId: binding.grantId,
        generation: binding.generation,
        sequence: inputSequence++,
        input: parsedInput.data,
      };
      if (bytesOf(JSON.stringify(payload)) > MAX_INPUT_BYTES) {
        close();
        throw new NativeSimulatorChannelError("NATIVE_INPUT_INVALID");
      }
      let ack;
      try {
        const raw = await sendRequest(payload, "input");
        ack = idleV4
          ? NativePreviewInputAckV4Schema.parse(raw)
          : NativePreviewInputAckSchema.parse(raw);
      } catch {
        close();
        throw new NativeSimulatorChannelError("NATIVE_INPUT_INVALID");
      }
      if (
        ack.sessionId !== binding.sessionId ||
        ack.grantId !== binding.grantId ||
        ack.generation !== binding.generation ||
        ack.sequence !== payload.sequence
      ) {
        close();
        throw new NativeSimulatorChannelError("NATIVE_INPUT_INVALID");
      }
      if ("idleDeadlineAt" in ack && typeof ack.idleDeadlineAt === "number")
        idleDeadlineAt = ack.idleDeadlineAt;
      // The channel stays open: only this input was turned down.
      if (ack.refused) throw new NativeSimulatorChannelError(REFUSED_INPUT_CODES[ack.refused]);
    },
    async keepRunning() {
      if (closed) throw new NativeSimulatorChannelError("PREVIEW_DISCONNECTED");
      if (!idleV4) throw new NativeSimulatorChannelError("PREVIEW_HOST_UNAVAILABLE");
      if (!Number.isSafeInteger(keepSequence))
        throw new NativeSimulatorChannelError("NATIVE_SESSION_STALE");
      const sequence = keepSequence++;
      const parsed = NativePreviewKeepRunningAckSchema.safeParse(
        await sendRequest(
          {
            type: "lyre.native.keep-running",
            sessionId: binding.sessionId,
            grantId: binding.grantId,
            generation: binding.generation,
            sequence,
          },
          "input",
        ),
      );
      if (!parsed.success) {
        close();
        throw new NativeSimulatorChannelError("NATIVE_RESPONSE_INVALID");
      }
      const response = parsed.data;
      if (
        response.sessionId !== binding.sessionId ||
        response.grantId !== binding.grantId ||
        response.generation !== binding.generation ||
        response.sequence !== sequence
      ) {
        close();
        throw new NativeSimulatorChannelError("NATIVE_RESPONSE_INVALID");
      }
      idleDeadlineAt = response.idleDeadlineAt;
      return idleDeadlineAt;
    },
    close,
  };
}

async function request(
  channel: NativeSimulatorTransport,
  payload: unknown,
  deadlineMs: number,
  kind?: string,
  onFailure?: () => void,
  bindPending?: (cancel?: (error: NativeSimulatorChannelError) => void) => void,
  frameExpectation?: {
    sessionId: string;
    grantId: string;
    generation: number;
    sequence: number;
    width: number;
    height: number;
  },
  frameLimits?: FrameChunkLimits,
): Promise<unknown> {
  const limits = frameLimits ?? V2_FRAME_LIMITS;
  return new Promise((resolve, reject) => {
    let settled = false;
    let metadata: ReturnType<typeof NativePreviewFrameSchema.parse> | undefined;
    const chunks: ArrayBuffer[] = [];
    let totalBytes = 0;
    let offClose = () => {};
    let offMessage = () => {};
    const finish = (error?: NativeSimulatorChannelError, value?: unknown) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      offMessage();
      offClose();
      bindPending?.();
      if (error) {
        onFailure?.();
        reject(error);
      } else resolve(value);
    };
    const timer = setTimeout(
      () => finish(new NativeSimulatorChannelError("PREVIEW_CONNECTION_TIMEOUT")),
      deadlineMs,
    );
    bindPending?.((error) => finish(error));
    offMessage = channel.message((data) => {
      try {
        if (kind === "frame-pair" && data instanceof ArrayBuffer) {
          if (metadata === undefined) throw new Error();
          const result = consumeFrameChunk(data, metadata, chunks, totalBytes, limits);
          totalBytes = result.totalBytes;
          if (result.binary !== undefined) finish(undefined, { metadata, binary: result.binary });
          return;
        }
        if (typeof data !== "string" || new TextEncoder().encode(data).byteLength > 16 * 1024)
          throw new Error();
        const parsed = fromAmbleWire(JSON.parse(data));
        if (NativeVideoResponseSchema.safeParse(parsed).success) return;
        if (kind === "frame-pair" && metadata !== undefined) throw new Error();
        if (kind === "frame-pair") {
          if (limits.sameFrames && isRecord(parsed) && parsed.type === "lyre.native.frame.same") {
            const same = NativePreviewFrameSameSchema.parse(parsed);
            if (frameExpectation) assertFrameMetadata(same, frameExpectation);
            finish(undefined, { same: true, metadata: same });
            return;
          }
          const parsedMetadata = NativePreviewFrameSchema.parse(parsed);
          if (frameExpectation) assertFrameMetadata(parsedMetadata, frameExpectation);
          metadata = parsedMetadata;
          if (metadata.chunkCount > NATIVE_PREVIEW_MAX_FRAME_CHUNKS) throw new Error();
          return;
        }
        finish(undefined, parsed);
      } catch {
        finish(new NativeSimulatorChannelError("NATIVE_RESPONSE_INVALID"));
      }
    });
    offClose = channel.closed(() =>
      finish(new NativeSimulatorChannelError("PREVIEW_DISCONNECTED")),
    );
    if (payload !== undefined)
      void Promise.resolve()
        .then(() => {
          if (!settled) return channel.send(JSON.stringify(payload));
          return undefined;
        })
        .catch(() => finish(new NativeSimulatorChannelError("PREVIEW_DISCONNECTED")));
  });
}

export type { NativeSimulatorVideoControl } from "./video.js";
