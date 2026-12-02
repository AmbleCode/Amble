import { z } from "zod";
import { PreviewTargetSchema } from "@getpaseo/protocol/preview-target";
import { PreviewNavigationPathSchema } from "@getpaseo/protocol/preview-navigation";
import {
  RenderedPreviewInputSchema,
  RENDERED_PREVIEW_MAX_FRAME_BYTES,
} from "@getpaseo/protocol/rendered-preview";

export const STUDIO_PREVIEW_CHANNEL = "lyre.studio.preview" as const;
export const PREVIEW_REQUEST_TIMEOUT_MS = 60_000;
export const PREVIEW_MAX_PENDING_REQUESTS = 32;
export interface StudioPreviewIdentity {
  sessionId: string;
  channelId: string;
  generation: number;
}
const Identifier = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const Envelope = z.object({
  channel: z.literal(STUDIO_PREVIEW_CHANNEL),
  version: z.literal(1),
  sessionId: Identifier,
  channelId: Identifier,
  generation: z.number().int().nonnegative(),
});
export const StudioPreviewRequestSchema = z.discriminatedUnion("operation", [
  Envelope.extend({
    kind: z.literal("request"),
    requestId: Identifier,
    operation: z.literal("open"),
    serverId: z.string().min(1).max(200),
    target: PreviewTargetSchema,
    initialPath: PreviewNavigationPathSchema.optional(),
  }).strict(),
  ...(["close", "state", "keepRunning", "frame"] as const).map((operation) =>
    Envelope.extend({
      kind: z.literal("request"),
      requestId: Identifier,
      operation: z.literal(operation),
      viewerId: Identifier,
    }).strict(),
  ),
  Envelope.extend({
    kind: z.literal("request"),
    requestId: Identifier,
    operation: z.literal("input"),
    viewerId: Identifier,
    event: RenderedPreviewInputSchema,
  }).strict(),
  Envelope.extend({
    kind: z.literal("request"),
    requestId: Identifier,
    operation: z.literal("cancel"),
    cancelledRequestId: Identifier,
  }).strict(),
]);
export type StudioPreviewRequest = z.infer<typeof StudioPreviewRequestSchema>;
export const PreviewFailureCodeSchema = z.enum([
  "PREVIEW_ACCESS_DENIED",
  "PREVIEW_ACCESS_REVOKED",
  "PREVIEW_ACCESS_UNAVAILABLE",
  "PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE",
  "PREVIEW_DISCONNECTED",
  "PREVIEW_CONNECTION_TIMEOUT",
  "PREVIEW_BUFFER_LIMIT",
  "PREVIEW_SESSION_EXPIRED",
  "PREVIEW_APP_STOPPED",
  "PREVIEW_STOP_FAILED",
  "PREVIEW_SOURCE_CHANGED",
  "PREVIEW_PAID_REQUIRED",
  "PREVIEW_POPUP_BLOCKED",
]);
export const StudioPreviewStateSchema = z
  .object({
    state: z.enum(["ready", "active", "expired", "revoked", "stopped", "disconnected"]),
    code: PreviewFailureCodeSchema.optional(),
    idleDeadlineAt: z.number().finite().optional(),
    idleStopFailed: z.boolean().optional(),
  })
  .strict();
export const StudioPreviewResultSchema = z.discriminatedUnion("operation", [
  Envelope.extend({
    kind: z.literal("result"),
    requestId: Identifier,
    operation: z.literal("open"),
    value: z
      .object({ viewerId: Identifier, frameDelayMs: z.number().int().min(16).max(1000) })
      .strict(),
  }).strict(),
  Envelope.extend({
    kind: z.literal("result"),
    requestId: Identifier,
    operation: z.literal("state"),
    value: StudioPreviewStateSchema,
  }).strict(),
  Envelope.extend({
    kind: z.literal("result"),
    requestId: Identifier,
    operation: z.literal("keepRunning"),
    value: z.object({ idleDeadlineAt: z.number().finite() }).strict(),
  }).strict(),
  Envelope.extend({
    kind: z.literal("result"),
    requestId: Identifier,
    operation: z.literal("frame"),
    value: z.array(z.number().int().min(0).max(255)).min(1).max(RENDERED_PREVIEW_MAX_FRAME_BYTES),
  }).strict(),
  ...(["close", "input", "cancel"] as const).map((operation) =>
    Envelope.extend({
      kind: z.literal("result"),
      requestId: Identifier,
      operation: z.literal(operation),
      value: z.null(),
    }).strict(),
  ),
]);
export type StudioPreviewResult = z.infer<typeof StudioPreviewResultSchema>;
export const StudioPreviewFailureSchema = Envelope.extend({
  kind: z.literal("failure"),
  requestId: Identifier,
  code: PreviewFailureCodeSchema,
}).strict();
export type StudioPreviewFailure = z.infer<typeof StudioPreviewFailureSchema>;
export const StudioPreviewEndedSchema = Envelope.extend({
  kind: z.literal("ended"),
  viewerId: Identifier,
  code: PreviewFailureCodeSchema,
}).strict();
export type StudioPreviewMessage =
  | StudioPreviewRequest
  | StudioPreviewResult
  | StudioPreviewFailure
  | z.infer<typeof StudioPreviewEndedSchema>;
export type StudioPreviewPost = (
  message: StudioPreviewMessage,
) => void | boolean | PromiseLike<void | boolean>;
export function previewEnvelope(identity: StudioPreviewIdentity) {
  return { ...identity, channel: STUDIO_PREVIEW_CHANNEL, version: 1 as const };
}
export function matchesPreviewIdentity(
  value: unknown,
  identity: StudioPreviewIdentity,
): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return (
    m.channel === STUDIO_PREVIEW_CHANNEL &&
    m.version === 1 &&
    m.sessionId === identity.sessionId &&
    m.channelId === identity.channelId &&
    m.generation === identity.generation
  );
}
export const previewError = (code: string) => Object.assign(new Error(code), { code });
export function safePreviewFailure(error: unknown): z.infer<typeof PreviewFailureCodeSchema> {
  const parsed = PreviewFailureCodeSchema.safeParse(error instanceof Error ? error.message : error);
  return parsed.success ? parsed.data : "PREVIEW_DISCONNECTED";
}
