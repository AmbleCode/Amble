import { z } from "zod";
import {
  DIRECT_INPUT_LEASE_MS,
  StreamAppLaunchRequestSchema,
  StreamAppLaunchResponseSchema,
  StreamResolvedAppLaunchDocumentSchema,
  StreamDenialCodeSchema,
  StreamEncoderSchema,
  StreamGrantSchema,
  StreamHostCapabilitiesSchema,
  StreamIceServerSchema,
  StreamInputEventSchema,
  StreamSessionOpenResultSchema,
  StreamSignalSchema,
  StreamVideoPreferenceSchema,
  StreamSourceIdSchema,
  StreamSourceSchema,
  StreamBitrateKbpsSchema,
  StreamBitrateResultSchema,
  StreamWindowSizeRequestSchema,
  StreamWindowSizeResultSchema,
} from "./remote-desktop.js";
import {
  StreamDesktopScreenSchema,
  NativeClipboardTextSchema,
  NativeClipboardPngSchema,
  isValidNativeClipboardRequest,
  NativeClipboardResultSchema,
  NativeSnapshotResultSchema,
  NativeAgentInputResultSchema,
  StreamDesktopPrivacyCurtainActionSchema,
  StreamDesktopPrivacyCurtainResultSchema,
  StreamVirtualDisplayCapabilitySchema,
  StreamVirtualDisplayCreateResultSchema,
  StreamVirtualDisplaySelectionSchema,
  StreamVirtualDisplayRemoveResultSchema,
} from "./whole-desktop.js";

/**
 * Host-engine bridge (Phase B). The desktop main process runs the Amble-native
 * engine (`DesktopStreamEngine`); the daemon owns sessions, grants and the
 * viewer doors. These messages carry registration and engine commands over the
 * daemon's own WebSocket protocol.
 *
 * Admission rule: `stream.engine.register.request` is answered only for a
 * local owner session (never a paired remote client), and commands flow only
 * to a registered engine. Registration carries the engine's source registry
 * and encoder capabilities so the daemon can answer `stream.apps.list` and
 * enforce admission synchronously; a capture that later fails retires its
 * session and the viewer's next lease check fails closed.
 */

export const StreamEngineRegisterRequestSchema = z.object({
  type: z.literal("stream.engine.register.request"),
  requestId: z.string().min(1).max(200),
  sources: z.array(StreamSourceSchema).max(64),
  /** Separate whole-desktop capture sources, never included in app grants. */
  desktopScreens: z.array(StreamDesktopScreenSchema).max(16).optional(),
  /** Local engine capability; absent on older bridge implementations. */
  virtualDisplay: StreamVirtualDisplayCapabilitySchema.optional(),
  capabilities: StreamHostCapabilitiesSchema,
  /** COMPAT(streamIce): added 2026-09-21; host-configured STUN/TURN servers. */
  iceServers: z.array(StreamIceServerSchema).max(8).optional(),
});
export type StreamEngineRegisterRequest = z.infer<typeof StreamEngineRegisterRequestSchema>;

export const StreamEngineRegisterResponseSchema = z.object({
  type: z.literal("stream.engine.register.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    registered: z.boolean(),
    code: StreamDenialCodeSchema.optional(),
  }),
});
export type StreamEngineRegisterResponse = z.infer<typeof StreamEngineRegisterResponseSchema>;

/** Daemon -> engine: open a capture session for an already-admitted viewer. */
export const StreamEngineOpenRequestSchema = z.object({
  type: z.literal("stream.engine.open.request"),
  requestId: z.string().min(1).max(200),
  videoPreference: StreamVideoPreferenceSchema.optional(),
  /** Minted daemon-side so the session survives an engine restart mapping. */
  sessionId: z.string().min(1).max(200),
  /** Opaque source id; the engine resolves it host-side. Never a path. */
  sourceId: StreamSourceIdSchema,
  grant: StreamGrantSchema,
  /** Host-owned macOS lock-screen consent. Never supplied by a viewing client. */
  allowLockedDesktop: z.boolean().optional(),
  /** Host-derived owner authority for Windows UAC. Never supplied by a viewer. */
  allowSecureDesktop: z.boolean().optional(),
  /** Host-negotiated desktop audio; missing means video-only. */
  systemAudio: z.boolean().optional(),
  /** Open a direct input channel for this control session (ADR-0336). */
  directInput: z.literal(true).optional(),
  requestedEncoder: StreamEncoderSchema.optional(),
  maxWidth: z.number().int().min(320).max(7680).optional(),
  maxHeight: z.number().int().min(200).max(4320).optional(),
  maxBitrateKbps: z.number().int().min(100).max(200000).optional(),
  maxFrameRate: z.number().int().min(15).max(120).optional(),
  iceServers: z.array(StreamIceServerSchema).max(8).optional(),
});
export type StreamEngineOpenRequest = z.infer<typeof StreamEngineOpenRequestSchema>;

export const StreamEngineOpenResponseSchema = z.object({
  type: z.literal("stream.engine.open.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sessionId: z.string().min(1).max(200),
    result: StreamSessionOpenResultSchema,
  }),
});
export type StreamEngineOpenResponse = z.infer<typeof StreamEngineOpenResponseSchema>;

/** Daemon -> engine: stop and release one session. */
export const StreamEngineStopMessageSchema = z.object({
  type: z.literal("stream.engine.stop"),
  payload: z.object({
    sessionId: z.string().min(1).max(200),
  }),
});
export type StreamEngineStopMessage = z.infer<typeof StreamEngineStopMessageSchema>;

/** Daemon -> engine: inject one input event into a control session. */
export const StreamEngineInputRequestSchema = z.object({
  type: z.literal("stream.engine.input.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  event: StreamInputEventSchema,
  /** Re-evaluated by the host for this event; absence keeps locked input denied. */
  allowLockedDesktop: z.boolean().optional(),
});
export type StreamEngineInputRequest = z.infer<typeof StreamEngineInputRequestSchema>;

/**
 * Daemon -> engine: the daemon just confirmed, or withdrew, this session's
 * authority for direct input. `ttlMs` zero withdraws it at once.
 */
export const StreamEngineInputLeaseSchema = z.object({
  type: z.literal("stream.engine.input.lease"),
  sessionId: z.string().min(1).max(200),
  /** When the daemon checked, on the clock both processes share. */
  issuedAtMs: z.number().int().min(0),
  ttlMs: z.number().int().min(0).max(DIRECT_INPUT_LEASE_MS),
  /** Re-evaluated at each confirmation; absence keeps locked input denied. */
  allowLockedDesktop: z.boolean().optional(),
});
export type StreamEngineInputLease = z.infer<typeof StreamEngineInputLeaseSchema>;

export const StreamEngineInputResponseSchema = z.object({
  type: z.literal("stream.engine.input.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sessionId: z.string().min(1).max(200),
    status: z.enum(["accepted", "denied"]),
    code: StreamDenialCodeSchema.optional(),
  }),
});
export type StreamEngineInputResponse = z.infer<typeof StreamEngineInputResponseSchema>;

export const StreamEngineResizeRequestSchema = z.object({
  type: z.literal("stream.engine.resize.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  size: StreamWindowSizeRequestSchema,
});
export type StreamEngineResizeRequest = z.infer<typeof StreamEngineResizeRequestSchema>;

export const StreamEngineResizeResponseSchema = z.object({
  type: z.literal("stream.engine.resize.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sessionId: z.string().min(1).max(200),
    result: StreamWindowSizeResultSchema,
  }),
});
export type StreamEngineResizeResponse = z.infer<typeof StreamEngineResizeResponseSchema>;

export const StreamEngineBitrateRequestSchema = z.object({
  type: z.literal("stream.engine.bitrate.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  maxBitrateKbps: StreamBitrateKbpsSchema,
});
export type StreamEngineBitrateRequest = z.infer<typeof StreamEngineBitrateRequestSchema>;
export const StreamEngineBitrateResponseSchema = z.object({
  type: z.literal("stream.engine.bitrate.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sessionId: z.string().min(1).max(200),
    result: StreamBitrateResultSchema,
  }),
});
export type StreamEngineBitrateResponse = z.infer<typeof StreamEngineBitrateResponseSchema>;

/**
 * COMPAT(privacyCurtain): daemon -> engine. The cover belongs to the host, not to one capture, so
 * the request carries no session. An engage also renews the engine's short lease: a cover the
 * daemon stops renewing lifts by itself.
 */
export const StreamEnginePrivacyCurtainRequestSchema = z.object({
  type: z.literal("stream.engine.privacy-curtain.request"),
  requestId: z.string().min(1).max(200),
  action: StreamDesktopPrivacyCurtainActionSchema,
});
export type StreamEnginePrivacyCurtainRequest = z.infer<
  typeof StreamEnginePrivacyCurtainRequestSchema
>;
export const StreamEnginePrivacyCurtainResponseSchema = z.object({
  type: z.literal("stream.engine.privacy-curtain.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamDesktopPrivacyCurtainResultSchema,
  }),
});
export type StreamEnginePrivacyCurtainResponse = z.infer<
  typeof StreamEnginePrivacyCurtainResponseSchema
>;

/** Engine -> daemon: a capture ended or failed; the session is retired. */
export const StreamEngineEndedMessageSchema = z.object({
  type: z.literal("stream.engine.ended"),
  payload: z.object({
    sessionId: z.string().min(1).max(200),
    reason: z.enum(["source-ended", "capture-error", "stopped"]),
  }),
});
export type StreamEngineEndedMessage = z.infer<typeof StreamEngineEndedMessageSchema>;

/**
 * Daemon <-> engine: one WebRTC signal for a session. The same shape travels
 * both directions; each side knows its own role. Signals for unknown sessions
 * are dropped by the receiver.
 */
export const StreamEngineSignalMessageSchema = z.object({
  type: z.literal("stream.engine.signal"),
  payload: z.object({
    sessionId: z.string().min(1).max(200),
    signal: StreamSignalSchema,
  }),
});
export type StreamEngineSignalMessage = z.infer<typeof StreamEngineSignalMessageSchema>;

/** Owner-authorized daemon commands to the registered local desktop engine. */
export const StreamEngineVirtualCreateRequestSchema = z.object({
  type: z.literal("stream.engine.virtual.create.request"),
  requestId: z.string().min(1).max(200),
  mode: StreamVirtualDisplaySelectionSchema,
});
export type StreamEngineVirtualCreateRequest = z.infer<
  typeof StreamEngineVirtualCreateRequestSchema
>;

export const StreamEngineVirtualCreateResponseSchema = z.object({
  type: z.literal("stream.engine.virtual.create.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamVirtualDisplayCreateResultSchema,
  }),
});
export type StreamEngineVirtualCreateResponse = z.infer<
  typeof StreamEngineVirtualCreateResponseSchema
>;

export const StreamEngineVirtualRemoveRequestSchema = z.object({
  type: z.literal("stream.engine.virtual.remove.request"),
  requestId: z.string().min(1).max(200),
  screenId: z.string().min(1).max(200),
});
export type StreamEngineVirtualRemoveRequest = z.infer<
  typeof StreamEngineVirtualRemoveRequestSchema
>;

export const StreamEngineVirtualRemoveResponseSchema = z.object({
  type: z.literal("stream.engine.virtual.remove.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamVirtualDisplayRemoveResultSchema,
  }),
});
export type StreamEngineVirtualRemoveResponse = z.infer<
  typeof StreamEngineVirtualRemoveResponseSchema
>;

/**
 * Engine -> daemon. The desktop client, the relayed renderer bridge and the
 * daemon session all switch on this union, so it lives with the wire shapes.
 */
export const StreamEngineLaunchRequestSchema = StreamAppLaunchRequestSchema.omit({
  document: true,
}).extend({
  type: z.literal("stream.engine.launch.request"),
  resolvedDocument: StreamResolvedAppLaunchDocumentSchema.optional(),
});
export type StreamEngineLaunchRequest = z.infer<typeof StreamEngineLaunchRequestSchema>;
export const StreamEngineLaunchResponseSchema = StreamAppLaunchResponseSchema.extend({
  type: z.literal("stream.engine.launch.response"),
});
export type StreamEngineLaunchResponse = z.infer<typeof StreamEngineLaunchResponseSchema>;

export const StreamEngineClipboardRequestSchema = z
  .object({
    type: z.literal("stream.engine.clipboard.request"),
    requestId: z.string().min(1).max(200),
    sessionId: z.string().min(1).max(200),
    authorized: z.literal(true),
    operation: z.enum(["read", "write"]),
    text: NativeClipboardTextSchema.optional(),
    png: NativeClipboardPngSchema.optional(),
    sync: z.boolean().optional(),
    images: z.boolean().optional(),
    auto: z.boolean().optional(),
  })
  .refine((request) =>
    isValidNativeClipboardRequest(request.operation, request.text, {
      png: request.png,
      sync: request.sync,
      images: request.images,
      auto: request.auto,
    }),
  );
export type StreamEngineClipboardRequest = z.infer<typeof StreamEngineClipboardRequestSchema>;
export const StreamEngineClipboardResponseSchema = z.object({
  type: z.literal("stream.engine.clipboard.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sessionId: z.string().min(1).max(200),
    result: NativeClipboardResultSchema,
  }),
});
export type StreamEngineClipboardResponse = z.infer<typeof StreamEngineClipboardResponseSchema>;

/**
 * One still frame of a native screen (ADR-0158). Unlike clipboard it names a host source, not a capture
 * session: an agent session is an Owner-approved record on the daemon and opens no WebRTC capture. The
 * daemon enforces approval, rate and size; the engine makes the final local lock and permission checks.
 */
export const StreamEngineSnapshotRequestSchema = z.object({
  type: z.literal("stream.engine.snapshot.request"),
  requestId: z.string().min(1).max(200),
  sourceId: z.string().min(1).max(200),
  authorized: z.literal(true),
  maxWidth: z.number().int().min(160).max(4096),
  maxHeight: z.number().int().min(160).max(4096),
  quality: z.number().int().min(30).max(90),
});
export type StreamEngineSnapshotRequest = z.infer<typeof StreamEngineSnapshotRequestSchema>;
export const StreamEngineSnapshotResponseSchema = z.object({
  type: z.literal("stream.engine.snapshot.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sourceId: z.string().min(1).max(200),
    result: NativeSnapshotResultSchema,
  }),
});
export type StreamEngineSnapshotResponse = z.infer<typeof StreamEngineSnapshotResponseSchema>;

/**
 * Input for an agent that controls a native screen (ADR-0165). Like the snapshot it names a host source
 * and opens no capture session. One batch is one whole action: the engine binds the input sink, applies
 * the events in order and unbinds, so no key or button can stay held between requests.
 */
export const StreamEngineAgentInputRequestSchema = z.object({
  type: z.literal("stream.engine.agent-input.request"),
  requestId: z.string().min(1).max(200),
  sourceId: z.string().min(1).max(200),
  authorized: z.literal(true),
  events: z.array(StreamInputEventSchema).min(1).max(128),
});
export type StreamEngineAgentInputRequest = z.infer<typeof StreamEngineAgentInputRequestSchema>;
export const StreamEngineAgentInputResponseSchema = z.object({
  type: z.literal("stream.engine.agent-input.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sourceId: z.string().min(1).max(200),
    result: NativeAgentInputResultSchema,
  }),
});
export type StreamEngineAgentInputResponse = z.infer<typeof StreamEngineAgentInputResponseSchema>;

export const StreamEngineHostMessageSchema = z.union([
  StreamEngineAgentInputResponseSchema,
  StreamEngineBitrateResponseSchema,
  StreamEnginePrivacyCurtainResponseSchema,
  StreamEngineClipboardResponseSchema,
  StreamEngineSnapshotResponseSchema,
  StreamEngineLaunchResponseSchema,
  StreamEngineRegisterRequestSchema,
  StreamEngineOpenResponseSchema,
  StreamEngineInputResponseSchema,
  StreamEngineResizeResponseSchema,
  StreamEngineEndedMessageSchema,
  StreamEngineSignalMessageSchema,
  StreamEngineVirtualCreateResponseSchema,
  StreamEngineVirtualRemoveResponseSchema,
]);
export type StreamEngineHostMessage = z.infer<typeof StreamEngineHostMessageSchema>;

/** Daemon -> engine commands: registration admission and session commands. */
export const StreamEngineDaemonMessageSchema = z.union([
  StreamEngineBitrateRequestSchema,
  StreamEnginePrivacyCurtainRequestSchema,
  StreamEngineClipboardRequestSchema,
  StreamEngineSnapshotRequestSchema,
  StreamEngineAgentInputRequestSchema,
  StreamEngineLaunchRequestSchema,
  StreamEngineRegisterResponseSchema,
  StreamEngineOpenRequestSchema,
  StreamEngineStopMessageSchema,
  StreamEngineInputRequestSchema,
  StreamEngineInputLeaseSchema,
  StreamEngineResizeRequestSchema,
  StreamEngineSignalMessageSchema,
  StreamEngineVirtualCreateRequestSchema,
  StreamEngineVirtualRemoveRequestSchema,
]);
export type StreamEngineDaemonMessage = z.infer<typeof StreamEngineDaemonMessageSchema>;
