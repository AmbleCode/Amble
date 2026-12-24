import { NativePreviewBindingSchema } from "./native-preview.js";
import { z } from "zod";
import { PreviewTargetSchema } from "./preview-target.js";
import { StreamSignalSchema, StreamIceServerSchema } from "./remote-desktop.js";

/**
 * Additive LAN-only data transport for owner/developer project preview. The
 * signaling session carries no app bytes and never grants desktop capture or
 * input. A separate amble.preview lease still admits each data channel.
 */
const RequestIdSchema = z.string().min(1).max(200);
const SessionIdSchema = z.string().min(24).max(128);
const BindingSecretSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const PREVIEW_RTC_LOCAL_PATH = "/api/client-preview/rtc";

export const PreviewRtcTargetSchema = PreviewTargetSchema;
export const PreviewRtcOpenRequestSchema = z
  .object({
    type: z.literal("preview.rtc.open.request"),
    requestId: RequestIdSchema,
    target: PreviewRtcTargetSchema,
    transport: z.literal("relay").optional(),
  })
  .strict();
export const PreviewRtcOpenResponseSchema = z
  .object({
    type: z.literal("preview.rtc.open.response"),
    payload: z
      .object({
        requestId: RequestIdSchema,
        result: z.discriminatedUnion("status", [
          z
            .object({
              status: z.literal("opened"),
              sessionId: SessionIdSchema,
              transport: z.literal("relay").optional(),
              iceServers: z.array(StreamIceServerSchema).min(1).max(8).optional(),
            })
            .strict(),
          z
            .object({
              status: z.literal("denied"),
              code: z.enum(["PREVIEW_ACCESS_DENIED", "PREVIEW_ACCESS_UNAVAILABLE"]),
            })
            .strict(),
        ]),
      })
      .strict(),
  })
  .strict();

export const PreviewRtcSignalRequestSchema = z
  .object({
    type: z.literal("preview.rtc.signal.request"),
    requestId: RequestIdSchema,
    sessionId: SessionIdSchema,
    signal: StreamSignalSchema,
  })
  .strict();
export const PreviewRtcSignalResponseSchema = z
  .object({
    type: z.literal("preview.rtc.signal.response"),
    payload: z.object({ requestId: RequestIdSchema, accepted: z.boolean() }).strict(),
  })
  .strict();
export const PreviewRtcSignalMessageSchema = z
  .object({
    type: z.literal("preview.rtc.signal"),
    payload: z.object({ sessionId: SessionIdSchema, signal: StreamSignalSchema }).strict(),
  })
  .strict();
export const PreviewRtcEndedMessageSchema = z
  .object({
    type: z.literal("preview.rtc.ended"),
    payload: z.object({ sessionId: SessionIdSchema }).strict(),
  })
  .strict();
export const PreviewRtcCloseRequestSchema = z
  .object({
    type: z.literal("preview.rtc.close.request"),
    requestId: RequestIdSchema,
    sessionId: SessionIdSchema,
  })
  .strict();
export const PreviewRtcCloseResponseSchema = z
  .object({
    type: z.literal("preview.rtc.close.response"),
    payload: z.object({ requestId: RequestIdSchema, closed: z.boolean() }).strict(),
  })
  .strict();

/** Local owner bridge only. bindingSecret never reaches the remote viewer. */
export const PreviewRtcEngineRegisterRequestSchema = z
  .object({
    type: z.literal("preview.rtc.engine.register.request"),
    requestId: RequestIdSchema,
    previewAuthentication: z.literal(true).optional(),
    /** Owner desktop can stream its embedded IDE engine (COMPAT(previewRenderedIde)). */
    ideEngine: z.literal(true).optional(),
  })
  .strict();
export const PreviewRtcEngineUnregisterRequestSchema = z
  .object({ type: z.literal("preview.rtc.engine.unregister.request"), requestId: RequestIdSchema })
  .strict();
export const PreviewRtcEngineRegisterResponseSchema = z
  .object({
    type: z.literal("preview.rtc.engine.register.response"),
    payload: z.object({ requestId: RequestIdSchema, registered: z.boolean() }).strict(),
  })
  .strict();
export const PreviewRtcEngineOpenRequestSchema = z
  .object({
    type: z.literal("preview.rtc.engine.open.request"),
    requestId: RequestIdSchema,
    sessionId: SessionIdSchema,
    bindingSecret: BindingSecretSchema,
    iceServers: z.array(StreamIceServerSchema).min(1).max(8).optional(),
    nativeBinding: NativePreviewBindingSchema.optional(),
    target: PreviewRtcTargetSchema,
    transport: z.literal("relay").optional(),
    hostIdentity: z
      .object({
        serverId: z.string().min(1).max(200),
        daemonPublicKeyB64: z.string().min(1).max(200),
      })
      .strict(),
  })
  .strict();
export const PreviewRtcEngineOpenResponseSchema = z
  .object({
    type: z.literal("preview.rtc.engine.open.response"),
    payload: z
      .object({ requestId: RequestIdSchema, sessionId: SessionIdSchema, ready: z.boolean() })
      .strict(),
  })
  .strict();
export const PreviewRtcEngineStopMessageSchema = z
  .object({
    type: z.literal("preview.rtc.engine.stop"),
    payload: z.object({ sessionId: SessionIdSchema }).strict(),
  })
  .strict();
export const PreviewRtcEngineEndedMessageSchema = z
  .object({
    type: z.literal("preview.rtc.engine.ended"),
    payload: z.object({ sessionId: SessionIdSchema }).strict(),
  })
  .strict();
export const PreviewRtcEngineSignalMessageSchema = z
  .object({
    type: z.literal("preview.rtc.engine.signal"),
    payload: z.object({ sessionId: SessionIdSchema, signal: StreamSignalSchema }).strict(),
  })
  .strict();

export const PreviewRtcEngineHostMessageSchema = z.discriminatedUnion("type", [
  PreviewRtcEngineRegisterRequestSchema,
  PreviewRtcEngineUnregisterRequestSchema,
  PreviewRtcEngineOpenResponseSchema,
  PreviewRtcEngineSignalMessageSchema,
  PreviewRtcEngineEndedMessageSchema,
]);
export const PreviewRtcEngineDaemonMessageSchema = z.discriminatedUnion("type", [
  PreviewRtcEngineRegisterResponseSchema,
  PreviewRtcEngineOpenRequestSchema,
  PreviewRtcEngineStopMessageSchema,
  PreviewRtcEngineSignalMessageSchema,
]);

export type PreviewRtcTarget = z.infer<typeof PreviewRtcTargetSchema>;
export type PreviewRtcSignal = z.infer<typeof StreamSignalSchema>;
export type PreviewRtcEngineHostMessage = z.infer<typeof PreviewRtcEngineHostMessageSchema>;
export type PreviewRtcEngineDaemonMessage = z.infer<typeof PreviewRtcEngineDaemonMessageSchema>;

/** Reject relay/server-reflexive ICE, including candidates embedded in SDP. */
export function isLanOnlyPreviewRtcSignal(signal: PreviewRtcSignal): boolean {
  if (signal.kind === "candidate") return isHostCandidate(signal.candidate);
  for (const line of signal.sdp.split(/\r?\n/)) {
    if (/^a=remote-candidates:/i.test(line)) return false;
    if (/^a=candidate:/i.test(line) && !isHostCandidate(line)) return false;
  }
  return true;
}

function isHostCandidate(candidate: string): boolean {
  const types = [...candidate.matchAll(/(?:^|\s)typ\s+(\S+)/gi)];
  return types.length === 1 && types[0]?.[1]?.toLowerCase() === "host";
}

/** LAN remains host-only; an admitted paid relay session also accepts standard ICE. */
export function isPreviewRtcSignalAllowed(signal: PreviewRtcSignal, transport?: "relay"): boolean {
  if (!transport) return isLanOnlyPreviewRtcSignal(signal);
  const candidateAllowed = (candidate: string) => {
    const types = [...candidate.matchAll(/(?:^|\s)typ\s+(\S+)/gi)];
    return (
      types.length === 1 &&
      ["host", "srflx", "prflx", "relay"].includes(types[0]![1]!.toLowerCase())
    );
  };
  if (signal.kind === "candidate") return candidateAllowed(signal.candidate);
  return signal.sdp
    .split(/\r?\n/)
    .every(
      (line) =>
        !/^a=remote-candidates:/i.test(line) &&
        (!/^a=candidate:/i.test(line) || candidateAllowed(line)),
    );
}
