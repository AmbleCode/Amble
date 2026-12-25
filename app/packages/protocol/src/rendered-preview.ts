import { z } from "zod";
import { PreviewTargetSchema } from "./preview-target.js";
import { PreviewNavigationPathSchema } from "./preview-navigation.js";
import {
  PreviewAuthCapturedIntentSchema,
  PreviewAuthSignalSchema,
} from "./preview-authentication.js";

/** Additive, exact-lease pixel preview. No client URL, port or desktop source. */
export const RENDERED_PREVIEW_MAX_FRAME_BYTES = 1024 * 1024;
export const RENDERED_PREVIEW_CHUNK_BYTES = 48 * 1024;
export const RENDERED_PREVIEW_MAX_CHUNKS = Math.ceil(
  RENDERED_PREVIEW_MAX_FRAME_BYTES / RENDERED_PREVIEW_CHUNK_BYTES,
);
const Credential = z.string().min(1).max(128);
const Token = z.string().min(1).max(128);
const RenderId = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
const RtcSessionId = z.string().min(24).max(128);
const Access = { credential: Credential, token: Token, remote: PreviewTargetSchema.optional() };
const Point = { x: z.number().finite().min(0).max(1920), y: z.number().finite().min(0).max(1080) };

export const RenderedPreviewInputSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("pointer"),
      action: z.enum(["move", "down", "up"]),
      ...Point,
      button: z.enum(["left", "right"]).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("scroll"),
      ...Point,
      deltaX: z.number().finite().min(-4096).max(4096),
      deltaY: z.number().finite().min(-4096).max(4096),
    })
    .strict(),
  z.object({ kind: z.literal("text"), text: z.string().min(1).max(4096) }).strict(),
  z
    .object({
      kind: z.literal("key"),
      action: z.enum(["down", "up"]),
      key: z.string().min(1).max(64),
      code: z.string().min(1).max(64),
    })
    .strict(),
]);
export type RenderedPreviewInput = z.infer<typeof RenderedPreviewInputSchema>;

export const RenderedPreviewRequestSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("amble.preview.render.open"),
      ...Access,
      width: z.number().int().min(320).max(1920),
      height: z.number().int().min(240).max(1080),
      initialPath: PreviewNavigationPathSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.preview.render.frame"),
      ...Access,
      renderId: RenderId,
      // A negotiated host may accept the same exact scoped request repeatedly
      // on one channel. Older hosts reject this field and keep one-shot frames.
      persistent: z.literal(true).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.preview.render.video"),
      ...Access,
      renderId: RenderId,
      sessionId: RtcSessionId,
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.preview.render.input"),
      ...Access,
      renderId: RenderId,
      event: RenderedPreviewInputSchema,
    })
    .strict(),
  z
    .object({ type: z.literal("amble.preview.render.close"), ...Access, renderId: RenderId })
    .strict(),
]);
export type RenderedPreviewRequest = z.infer<typeof RenderedPreviewRequestSchema>;

export const RenderedPreviewOpenedSchema = z
  .object({
    type: z.literal("amble.preview.render.opened"),
    renderId: RenderId,
    width: z.number().int().min(320).max(1920),
    height: z.number().int().min(240).max(1080),
  })
  .strict();
export const RenderedPreviewFrameHeadSchema = z
  .object({
    type: z.literal("amble.preview.render.frame"),
    renderId: RenderId,
    codec: z.literal("jpeg"),
    byteLength: z.number().int().min(1).max(RENDERED_PREVIEW_MAX_FRAME_BYTES),
    chunkCount: z.number().int().min(1).max(RENDERED_PREVIEW_MAX_CHUNKS),
  })
  .strict();
export const RenderedPreviewInputAckSchema = z
  .object({
    type: z.literal("amble.preview.render.input.ack"),
    renderId: RenderId,
  })
  .strict();
export const RenderedPreviewVideoAckSchema = z
  .object({ type: z.literal("amble.preview.render.video.ack"), renderId: RenderId })
  .strict();
export const RenderedPreviewClosedSchema = z
  .object({
    type: z.literal("amble.preview.render.closed"),
    renderId: RenderId,
  })
  .strict();

/** Local owner bridge. Only the daemon may supply the pinned loopback port. */
const EngineRequestId = z.string().min(1).max(200);
export const RenderedPreviewEngineOpenSchema = z
  .object({
    type: z.literal("preview.render.engine.open.request"),
    requestId: EngineRequestId,
    renderId: RenderId,
    port: z.number().int().min(1).max(65535),
    initialPath: PreviewNavigationPathSchema.optional(),
    width: z.number().int().min(320).max(1920),
    height: z.number().int().min(240).max(1080),
  })
  .strict();
export const RenderedPreviewEngineFrameSchema = z
  .object({
    type: z.literal("preview.render.engine.frame.request"),
    requestId: EngineRequestId,
    renderId: RenderId,
  })
  .strict();
export const RenderedPreviewEngineInputSchema = z
  .object({
    type: z.literal("preview.render.engine.input.request"),
    requestId: EngineRequestId,
    renderId: RenderId,
    event: RenderedPreviewInputSchema,
  })
  .strict();
export const RenderedPreviewEngineVideoSchema = z
  .object({
    type: z.literal("preview.render.engine.video.request"),
    requestId: EngineRequestId,
    renderId: RenderId,
    sessionId: RtcSessionId,
  })
  .strict();
/**
 * Asks the owner desktop to start (or reuse) its embedded IDE engine for one
 * project folder. The daemon derives the folder from its own workspace registry;
 * a remote viewer never supplies it. The engine's token stays in Electron main.
 */
export const RenderedPreviewEngineIdeSchema = z
  .object({
    type: z.literal("preview.render.engine.ide.request"),
    requestId: EngineRequestId,
    renderId: RenderId,
    folder: z.string().min(1).max(4096),
  })
  .strict();
export const RenderedPreviewEngineCloseSchema = z
  .object({
    type: z.literal("preview.render.engine.close"),
    renderId: RenderId,
  })
  .strict();
export const RenderedPreviewEngineAuthStatusSchema = z
  .object({
    type: z.literal("preview.render.engine.auth.status.request"),
    requestId: EngineRequestId,
    renderId: RenderId,
  })
  .strict();
export const RenderedPreviewEngineAuthCompleteSchema = z
  .object({
    type: z.literal("preview.render.engine.auth.complete.request"),
    requestId: EngineRequestId,
    renderId: RenderId,
    signal: PreviewAuthSignalSchema,
  })
  .strict();
export const RenderedPreviewEngineAuthAbortSchema = z
  .object({
    type: z.literal("preview.render.engine.auth.abort"),
    requestId: EngineRequestId,
    renderId: RenderId,
  })
  .strict();
export const RenderedPreviewEngineResultSchema = z
  .object({
    type: z.literal("preview.render.engine.result"),
    payload: z
      .object({
        requestId: EngineRequestId,
        renderId: RenderId,
        ok: z.boolean(),
        /** Answer to `preview.render.engine.ide.request`: loopback port and workbench path. */
        ide: z
          .object({
            port: z.number().int().min(1).max(65535),
            runtimeId: z.string().min(1).max(128),
            path: PreviewNavigationPathSchema,
          })
          .strict()
          .optional(),
        authIntent: PreviewAuthCapturedIntentSchema.nullable().optional(),
        jpegBase64: z
          .string()
          .max(Math.ceil(RENDERED_PREVIEW_MAX_FRAME_BYTES / 3) * 4)
          .optional(),
      })
      .strict(),
  })
  .strict();
export const RenderedPreviewEngineDaemonMessageSchema = z.discriminatedUnion("type", [
  RenderedPreviewEngineOpenSchema,
  RenderedPreviewEngineFrameSchema,
  RenderedPreviewEngineVideoSchema,
  RenderedPreviewEngineInputSchema,
  RenderedPreviewEngineIdeSchema,
  RenderedPreviewEngineCloseSchema,
  RenderedPreviewEngineAuthStatusSchema,
  RenderedPreviewEngineAuthCompleteSchema,
  RenderedPreviewEngineAuthAbortSchema,
]);
export const RenderedPreviewEngineHostMessageSchema = RenderedPreviewEngineResultSchema;
export type RenderedPreviewEngineDaemonMessage = z.infer<
  typeof RenderedPreviewEngineDaemonMessageSchema
>;
export type RenderedPreviewEngineHostMessage = z.infer<
  typeof RenderedPreviewEngineHostMessageSchema
>;
