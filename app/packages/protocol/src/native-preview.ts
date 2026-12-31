import { z } from "zod";
import { PreviewIdleSettingsSchema } from "./preview-idle.js";
import { PreviewTargetSchema } from "./preview-target.js";

/** Versioned extension of the authenticated preview channel, never an HTTP URL. */
export const NATIVE_PREVIEW_CHANNEL_VERSION = 2;
export const NATIVE_PREVIEW_MAX_INPUT_BYTES = 16 * 1024;
// A 13-inch iPad home screen is a 5 MB PNG, so 4 MiB ended the session there.
export const NATIVE_PREVIEW_MAX_FRAME_BYTES = 16 * 1024 * 1024;
export const NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES = 60 * 1024;
export const NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES = 16;
export const NATIVE_PREVIEW_FRAME_CHUNK_BYTES =
  NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES - NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES;
export const NATIVE_PREVIEW_MAX_FRAME_CHUNKS = Math.ceil(
  NATIVE_PREVIEW_MAX_FRAME_BYTES / NATIVE_PREVIEW_FRAME_CHUNK_BYTES,
);
/**
 * v3 frame flow: larger chunk records and unchanged-frame replies. A daemon
 * advertises `server_info.features.nativePreviewFrames` before a client may open
 * v3; v2 peers keep the 60 KiB record limit and always receive full frames.
 */
export const NATIVE_PREVIEW_FRAME_V3_VERSION = 3;
/** v4 adds app idle status and explicit Keep running without changing v2/v3 replies. */
export const NATIVE_PREVIEW_IDLE_V4_VERSION = 4;
export const NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES = 512 * 1024;
export const NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES =
  NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES - NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES;
export const NATIVE_PREVIEW_FRAME_V3_MAX_FRAME_CHUNKS = Math.ceil(
  NATIVE_PREVIEW_MAX_FRAME_BYTES / NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES,
);
const Id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/u);
export const NativePreviewGrantScopeSchema = z
  .object({ projectId: Id, targetId: Id, grant: z.enum(["view", "control"]) })
  .strict();
export type NativePreviewGrantScope = z.infer<typeof NativePreviewGrantScopeSchema>;
export const NativePreviewShareSchema = z
  .object({
    target: PreviewTargetSchema,
    scope: NativePreviewGrantScopeSchema,
  })
  .strict();
export type NativePreviewShare = z.infer<typeof NativePreviewShareSchema>;

/**
 * Explicit native preview grant held by an owner/developer pairing. The
 * app-only family stores `NativePreviewGrantScope` on a preview *device*, whose
 * target is the device's own share. An owner/developer pairing is not a device
 * and chooses its own target, so this scope names the workspace as well: the
 * host resolves `scriptName` as `native-<targetId>`, and a grant must not be
 * satisfiable by a second workspace that happens to expose the same target id.
 *
 * Presence of this record is the only thing that authorizes native preview for
 * this family. `workspace.read`, `workspace.write` and project membership narrow
 * it; they never create it.
 *
 * COMPAT(owner-native-preview-grant): added in 0.9.7-beta.50, remove after
 * 2027-03-26. The field is optional and never required, so an older host still
 * parses a newer pairing snapshot — it simply ignores the grant and therefore
 * denies owner-family native preview, which is the intended fail-closed
 * direction for a rollback.
 */
export const NativePreviewOwnerGrantScopeSchema = z
  .object({
    projectId: Id,
    workspaceId: Id,
    targetId: Id,
    grant: z.enum(["view", "control"]),
  })
  .strict();
export type NativePreviewOwnerGrantScope = z.infer<typeof NativePreviewOwnerGrantScopeSchema>;

/**
 * The bounded set of native preview grants one pairing holds. Bounded because
 * the record is persisted inside the 2 MiB pairing snapshot alongside every
 * other pairing; an unbounded list would let one principal crowd out others.
 */
export const NativePreviewOwnerGrantsSchema = z.array(NativePreviewOwnerGrantScopeSchema).max(16);
export type NativePreviewOwnerGrants = z.infer<typeof NativePreviewOwnerGrantsSchema>;

export const NativePreviewOpenSchema = z
  .object({
    type: z.literal("lyre.native.open"),
    version: z.literal(NATIVE_PREVIEW_CHANNEL_VERSION),
    credential: z.string().min(1).max(128),
    target: PreviewTargetSchema,
    targetId: Id,
    grant: z.enum(["view", "control"]),
    remote: PreviewTargetSchema.optional(),
  })
  .strict();
export type NativePreviewOpen = z.infer<typeof NativePreviewOpenSchema>;
export const NativePreviewOpenV3Schema = z
  .object({
    type: z.literal("lyre.native.open"),
    version: z.literal(NATIVE_PREVIEW_FRAME_V3_VERSION),
    credential: z.string().min(1).max(128),
    target: PreviewTargetSchema,
    targetId: Id,
    grant: z.enum(["view", "control"]),
    remote: PreviewTargetSchema.optional(),
  })
  .strict();
export type NativePreviewOpenV3 = z.infer<typeof NativePreviewOpenV3Schema>;
export const NativePreviewOpenV4Schema = NativePreviewOpenV3Schema.extend({
  version: z.literal(NATIVE_PREVIEW_IDLE_V4_VERSION),
  includeIdleSettings: z.literal(true).optional(),
});
export type NativePreviewOpenV4 = z.infer<typeof NativePreviewOpenV4Schema>;
/**
 * v5 is a v2 viewer that can also take live video (see native-preview-stream). Screenshots keep
 * the small v2 records, which every route carries, the direct one included.
 */
export const NATIVE_PREVIEW_VIDEO_VERSION = 5;
export const NativePreviewOpenV5Schema = NativePreviewOpenSchema.extend({
  version: z.literal(NATIVE_PREVIEW_VIDEO_VERSION),
});
export type NativePreviewOpenV5 = z.infer<typeof NativePreviewOpenV5Schema>;
export const NativePreviewOpenAnySchema = z.discriminatedUnion("version", [
  NativePreviewOpenSchema,
  NativePreviewOpenV3Schema,
  NativePreviewOpenV4Schema,
  NativePreviewOpenV5Schema,
]);

export const NativePreviewBindingSchema = z
  .object({
    projectId: Id,
    workspaceId: Id,
    targetId: Id,
    deviceId: Id,
    sessionId: Id,
    grantId: Id,
    generation: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    grant: z.enum(["view", "control"]),
  })
  .strict();
export type NativePreviewBinding = z.infer<typeof NativePreviewBindingSchema>;

export const NativePreviewViewportSchema = z
  .object({
    width: z.number().int().min(1).max(7680),
    height: z.number().int().min(1).max(4320),
  })
  .strict();
export type NativePreviewViewport = z.infer<typeof NativePreviewViewportSchema>;

const Coordinate = z.number().int().min(0).max(16384);
/** The existing text action retains its 4096 UTF-16 unit field limit. */
export const NATIVE_PREVIEW_MAX_TEXT_CHARACTERS = 4096;
/**
 * The whole native-input envelope is capped at 16 KiB. Multi-byte text must fit
 * alongside the session/grant identifiers, so the text payload has its own
 * UTF-8 ceiling and the host never accepts characters it cannot encode.
 */
export const NATIVE_PREVIEW_MAX_TEXT_BYTES = 12 * 1024;
const LONE_SURROGATE = /\p{Cs}/u;

function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
      const low = text.charCodeAt(index + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}
/** Reject lone surrogates and text the bounded host envelope cannot carry. */
export function nativePreviewTextTooLarge(text: string): boolean {
  return (
    LONE_SURROGATE.test(text) ||
    text.length > NATIVE_PREVIEW_MAX_TEXT_CHARACTERS ||
    utf8ByteLength(text) > NATIVE_PREVIEW_MAX_TEXT_BYTES
  );
}
export const NativePreviewTextSchema = z
  .string()
  .min(1)
  .max(NATIVE_PREVIEW_MAX_TEXT_CHARACTERS)
  .refine((text) => !nativePreviewTextTooLarge(text));
export const NativePreviewInputSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("touch"),
      action: z.enum(["down", "move", "up"]),
      pointerId: z.number().int().min(0).max(31),
      x: Coordinate,
      y: Coordinate,
    })
    .strict(),
  z
    .object({
      kind: z.literal("swipe"),
      x1: Coordinate,
      y1: Coordinate,
      x2: Coordinate,
      y2: Coordinate,
      durationMs: z.number().int().min(1).max(30_000),
    })
    .strict(),
  z.object({ kind: z.literal("text"), text: NativePreviewTextSchema }).strict(),
  z.object({ kind: z.literal("orientation"), value: z.enum(["portrait", "landscape"]) }).strict(),
  // Sent only to hosts that advertise `features.nativePreviewDeviceInput`.
  z.object({ kind: z.literal("button"), value: z.enum(["home", "action"]) }).strict(),
  z.object({ kind: z.literal("crown"), delta: z.number().min(-10).max(10) }).strict(),
  // A folding Simulator's two screens. Sent only to hosts that advertise `features.nativePreviewFold`.
  z.object({ kind: z.literal("fold"), value: z.enum(["folded", "open"]) }).strict(),
]);
export type NativePreviewInput = z.infer<typeof NativePreviewInputSchema>;
const RequestBinding = {
  sessionId: Id,
  grantId: Id,
  generation: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
};
export const NativePreviewRequestSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("lyre.native.frame"),
      ...RequestBinding,
      width: z.number().int().min(1).max(7680),
      height: z.number().int().min(1).max(4320),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.native.input"),
      ...RequestBinding,
      input: NativePreviewInputSchema,
    })
    .strict(),
  z.object({ type: z.literal("lyre.native.keep-running"), ...RequestBinding }).strict(),
]);
export type NativePreviewRequest = z.infer<typeof NativePreviewRequestSchema>;

export const NativePreviewOpenedSchema = z
  .object({
    type: z.literal("lyre.native.opened"),
    version: z.literal(NATIVE_PREVIEW_CHANNEL_VERSION),
    binding: NativePreviewBindingSchema,
    viewport: NativePreviewViewportSchema,
  })
  .strict();
export const NativePreviewOpenedV3Schema = z
  .object({
    type: z.literal("lyre.native.opened"),
    version: z.literal(NATIVE_PREVIEW_FRAME_V3_VERSION),
    binding: NativePreviewBindingSchema,
    viewport: NativePreviewViewportSchema,
    frameChunkRecordBytes: z.literal(NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES),
  })
  .strict();
export const NativePreviewOpenedV4Schema = NativePreviewOpenedV3Schema.extend({
  version: z.literal(NATIVE_PREVIEW_IDLE_V4_VERSION),
  idleDeadlineAt: z.number().int().nonnegative().optional(),
  idleSettings: PreviewIdleSettingsSchema.optional(),
});
export const NativePreviewOpenedV5Schema = NativePreviewOpenedSchema.extend({
  version: z.literal(NATIVE_PREVIEW_VIDEO_VERSION),
  /** Whether this target can produce video. False keeps screenshots. */
  video: z.boolean(),
  /**
   * Sent only by the same computer's IPC viewer, which carries everything a v4 open does:
   * larger screenshot records and the idle notice. A network route sends neither.
   */
  frameChunkRecordBytes: z.literal(NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES).optional(),
  idleDeadlineAt: z.number().int().nonnegative().optional(),
});
export const NativePreviewIdleStatusRequestSchema = z
  .object({
    type: z.literal("lyre.native.idle-status"),
    ...RequestBinding,
  })
  .strict();
export const NativePreviewIdleStatusSchema = z
  .object({
    type: z.literal("lyre.native.idle-status"),
    ...RequestBinding,
    idleSettings: PreviewIdleSettingsSchema,
    idleDeadlineAt: z.number().int().nonnegative().optional(),
  })
  .strict();
export const NativePreviewOpenedAnySchema = z.discriminatedUnion("version", [
  NativePreviewOpenedSchema,
  NativePreviewOpenedV3Schema,
  NativePreviewOpenedV4Schema,
  NativePreviewOpenedV5Schema,
]);
export const NativePreviewFrameSchema = z
  .object({
    type: z.literal("lyre.native.frame"),
    ...RequestBinding,
    width: z.number().int().min(1).max(7680),
    height: z.number().int().min(1).max(4320),
    codec: z.literal("png"),
    byteLength: z.number().int().min(1).max(NATIVE_PREVIEW_MAX_FRAME_BYTES),
    chunkCount: z.number().int().min(1).max(NATIVE_PREVIEW_MAX_FRAME_CHUNKS),
  })
  .strict();
/** v3 reply that reuses the viewer's previous frame; no chunks follow. */
export const NativePreviewFrameSameSchema = z
  .object({
    type: z.literal("lyre.native.frame.same"),
    ...RequestBinding,
    width: z.number().int().min(1).max(7680),
    height: z.number().int().min(1).max(4320),
    codec: z.literal("png"),
  })
  .strict();
export const NativePreviewInputAckSchema = z
  .object({
    type: z.literal("lyre.native.input.ack"),
    ...RequestBinding,
    // The host kept the session but typed nothing. Older viewers reject the field and
    // reconnect, which is what a refused input already did to them.
    refused: z.enum(["text-unsupported", "text-too-long", "text-no-field"]).optional(),
  })
  .strict();
export const NativePreviewInputAckV4Schema = NativePreviewInputAckSchema.extend({
  idleDeadlineAt: z.number().int().nonnegative().optional(),
});
export const NativePreviewKeepRunningAckSchema = z
  .object({
    type: z.literal("lyre.native.keep-running.ack"),
    ...RequestBinding,
    idleDeadlineAt: z.number().int().nonnegative(),
  })
  .strict();
