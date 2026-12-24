import { z } from "zod";
import {
  NativePreviewBindingSchema,
  NativePreviewViewportSchema,
  NATIVE_PREVIEW_MAX_FRAME_BYTES,
} from "./native-preview.js";
import { StreamSignalSchema, StreamIceServerSchema } from "./remote-desktop.js";

export const NATIVE_PREVIEW_VIDEO_VERSION = 1;
const RequestId = z.string().min(1).max(128);
const SessionId = z.string().min(24).max(128);
const SourceId = z.string().regex(/^[A-Za-z0-9_-]{32}$/u);
// Source dimensions precede canvas scaling. An iPhone Simulator can be taller
// than 2560 pixels; retain the existing native viewport and four-megapixel budget.
const Viewport = NativePreviewViewportSchema.shape;
const boundedSourcePixels = (value: { width: number; height: number }) =>
  value.width * value.height <= 4_000_000;
/** Experimental opt-in messages on an already authenticated native channel.
 * These do not authorize builds, desktop capture or native input. Older peers
 * never receive them, and shipping capability advertisement remains disabled.
 */
export const NativeVideoOpenSchema = z
  .object({
    type: z.literal("amble.native.video.open"),
    version: z.literal(NATIVE_PREVIEW_VIDEO_VERSION),
    requestId: RequestId,
    binding: NativePreviewBindingSchema,
    transport: z.literal("relay").optional(),
  })
  .strict();
export const NativeVideoSignalSchema = z
  .object({
    type: z.literal("amble.native.video.signal"),
    requestId: RequestId,
    binding: NativePreviewBindingSchema,
    sessionId: SessionId,
    signal: StreamSignalSchema,
  })
  .strict();
export const NativeVideoCloseSchema = z
  .object({
    type: z.literal("amble.native.video.close"),
    requestId: RequestId,
    binding: NativePreviewBindingSchema,
    sessionId: SessionId,
  })
  .strict();
export const NativeVideoRequestSchema = z.discriminatedUnion("type", [
  NativeVideoOpenSchema,
  NativeVideoSignalSchema,
  NativeVideoCloseSchema,
]);
export type NativeVideoRequest = z.infer<typeof NativeVideoRequestSchema>;
export const NativeVideoResponseSchema = z.union([
  z
    .object({
      type: z.literal("amble.native.video.opened"),
      requestId: RequestId,
      status: z.literal("opened"),
      version: z.literal(NATIVE_PREVIEW_VIDEO_VERSION),
      binding: NativePreviewBindingSchema,
      sessionId: SessionId,
      transport: z.literal("relay").optional(),
      iceServers: z.array(StreamIceServerSchema).min(1).max(8).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.native.video.opened"),
      requestId: RequestId,
      status: z.literal("denied"),
      code: z.enum(["PREVIEW_ACCESS_DENIED", "PREVIEW_ACCESS_UNAVAILABLE"]),
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.native.video.signal.ack"),
      requestId: RequestId,
      accepted: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.native.video.closed"),
      requestId: RequestId,
      sessionId: SessionId,
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.native.video.signal"),
      binding: NativePreviewBindingSchema,
      sessionId: SessionId,
      signal: StreamSignalSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.native.video.ended"),
      binding: NativePreviewBindingSchema,
      sessionId: SessionId,
    })
    .strict(),
]);
export type NativeVideoResponse = z.infer<typeof NativeVideoResponseSchema>;

/** Trusted local owner bridge. The server mints sourceId after exact native
 * admission; a client cannot supply a serial, window, URL or source handle.
 */
export const NativeVideoEngineBindSchema = z
  .object({
    type: z.literal("preview.native.engine.bind.request"),
    requestId: RequestId,
    sourceId: SourceId,
    sessionId: SessionId,
    ...Viewport,
  })
  .strict()
  .refine(boundedSourcePixels);
export const NativeVideoEngineFrameSchema = z
  .object({
    type: z.literal("preview.native.engine.frame.request"),
    requestId: RequestId,
    sourceId: SourceId,
    sequence: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    ...Viewport,
    pngBase64: z
      .string()
      .min(4)
      .max(Math.ceil(NATIVE_PREVIEW_MAX_FRAME_BYTES / 3) * 4)
      .regex(/^[A-Za-z0-9+/]*={0,2}$/u),
  })
  .strict()
  .refine(boundedSourcePixels);
/** Trusted local Android AU; it carries no target selector or browser authority. */
export const NativeVideoEngineUnitSchema = z
  .object({
    type: z.literal("preview.native.engine.unit.request"),
    requestId: RequestId,
    sourceId: SourceId,
    sessionId: SessionId,
    sequence: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    codec: z.string().regex(/^avc1\.[0-9a-f]{6}$/iu),
    format: z.literal("annex-b"),
    ...Viewport,
    bytesBase64: z
      .string()
      .min(8)
      .max(Math.ceil(NATIVE_PREVIEW_MAX_FRAME_BYTES / 3) * 4)
      .regex(/^[A-Za-z0-9+/]*={0,2}$/u),
    keyframe: z.boolean(),
    timestampUs: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    timestampOrigin: z.literal("host-arrival"),
    discontinuity: z.boolean(),
    configurationGeneration: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  })
  .strict()
  .refine(boundedSourcePixels);
export const NativeVideoEngineCloseSchema = z
  .object({
    type: z.literal("preview.native.engine.close"),
    sourceId: SourceId,
  })
  .strict();
export const NativeVideoEngineResponseSchema = z
  .object({
    type: z.literal("preview.native.engine.response"),
    payload: z.object({ requestId: RequestId, sourceId: SourceId, ok: z.boolean() }).strict(),
  })
  .strict();
export const NativeVideoEngineDaemonMessageSchema = z.discriminatedUnion("type", [
  NativeVideoEngineBindSchema,
  NativeVideoEngineFrameSchema,
  NativeVideoEngineUnitSchema,
  NativeVideoEngineCloseSchema,
]);
export type NativeVideoEngineDaemonMessage = z.infer<typeof NativeVideoEngineDaemonMessageSchema>;
export type NativeVideoEngineHostMessage = z.infer<typeof NativeVideoEngineResponseSchema>;
