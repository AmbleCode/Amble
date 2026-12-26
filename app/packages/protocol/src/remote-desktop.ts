import { z } from "zod";

/**
 * Phase A remote-desktop control plane (no media).
 *
 * Engine-neutral seam: this file owns the contract (capture / encode /
 * transport / input) plus additive wire schemas. The Amble-native host engine
 * implements `StreamEngineHost` against opaque source IDs; the viewer
 * consumes `StreamEngineClient`. No GPL engine code is used or vendored.
 *
 * Isolation rules enforced by shape, not comments:
 * - Sources are OPAQUE IDs (`sourceId` matches `[A-Za-z0-9][A-Za-z0-9_-]*`,
 *   no slashes or paths). Raw host paths never reach the client.
 * - `view` and `control` are separate grants. A view grant must not allow
 *   input; the host enforces this and returns `STREAM_INPUT_DENIED`.
 */

// Gate once on `server_info.features.streamRemoteApp` before using any
// `stream.*` RPC. Old daemons omit the flag; old apps ignore the new types.
export const STREAM_REMOTE_APP_FEATURE = "streamRemoteApp" as const;

export const StreamSourceKindSchema = z.enum(["unity-project", "file", "command"]);
export type StreamSourceKind = z.infer<typeof StreamSourceKindSchema>;

/** Explicit owner-selected adapter; executable names never establish tool identity. */
export const StreamProjectToolSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/);
export type StreamProjectTool = z.infer<typeof StreamProjectToolSchema>;

export const StreamEncoderSchema = z.enum([
  "nvenc",
  "vaapi",
  "amf",
  "quicksync",
  "videotoolbox",
  "software",
]);
export type StreamEncoder = z.infer<typeof StreamEncoderSchema>;

export const StreamGrantSchema = z.enum(["view", "control"]);
export type StreamGrant = z.infer<typeof StreamGrantSchema>;

/** COMPAT(videoPreference): optional until 2027-04-05 and supported peers advertise it. */
export const StreamVideoPreferenceSchema = z.enum(["detail", "motion"]);
export type StreamVideoPreference = z.infer<typeof StreamVideoPreferenceSchema>;

/** Opaque per-app handle. Never a path: slashes, dots-dirs, and drive specs fail. */
export const StreamSourceIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
export type StreamSourceId = z.infer<typeof StreamSourceIdSchema>;

export const StreamSourceSchema = z.object({
  sourceId: StreamSourceIdSchema,
  kind: StreamSourceKindSchema,
  /** COMPAT(projectApps): 2026-10-03; absent means all projects. Presentation, never authority. */
  projectIds: z.array(z.string().min(1).max(200)).max(100).optional(),
  projectTool: StreamProjectToolSchema.optional(),
  projectLaunchTarget: z.enum(["project", "file"]).optional(),
  projectFileExtensions: z
    .array(
      z
        .string()
        .min(2)
        .max(32)
        .regex(/^\.[A-Za-z0-9][A-Za-z0-9._-]*$/),
    )
    .max(32)
    .optional(),
  /** A supported document adapter, not proof of a document-to-window binding. */
  documentLaunchAvailable: z.boolean().optional(),
  /** Display label chosen host-side. Never a filesystem path. */
  title: z.string().min(1).max(200),
  detail: z.string().min(1).max(300).optional(),
  /** Bounded icon of the matched saved app. Absent on older hosts or without a window icon. */
  iconPngDataUrl: z
    .string()
    .max(32768)
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/)
    .optional(),
  /** False when a saved app has no capturable window. Older hosts omit this. */
  available: z.boolean().optional(),
  /** COMPAT(appLaunch): absence means remote starting is unsupported. */
  launchAvailable: z.boolean().optional(),
  /** Host-confirmed per-source input support and current principal's grant. */
  controlAvailable: z.boolean().optional(),
  /** COMPAT(appWindowSize): beta.62; keep optional until 2027-09-29 and the host floor includes beta.62. */
  windowResize: z.boolean().optional(),
});
export type StreamSource = z.infer<typeof StreamSourceSchema>;

/** The data channel a host opens for input that goes straight to it (ADR-0336). */
export const DIRECT_INPUT_CHANNEL = "amble-input-v1";
/** How long a host applies direct input after the daemon last confirmed access. */
export const DIRECT_INPUT_LEASE_MS = 1_000;
/** Largest serialized input event a host accepts from the direct channel. */
export const DIRECT_INPUT_MAX_MESSAGE_LENGTH = 8_192;

/**
 * Sent by the host to the viewer on the direct input channel when the window under
 * remote input belongs to a program Windows protects from it. Viewers that do not
 * know the message ignore it.
 */
export function encodeInputProtectedNotice(protectedNow: boolean): string {
  return JSON.stringify({ type: "input-protected", protected: protectedNow });
}

/** The reported state, or null for anything that is not this notice. */
export function parseInputProtectedNotice(data: unknown): boolean | null {
  if (typeof data !== "string" || data.length > 128) return null;
  try {
    const value = JSON.parse(data) as { type?: unknown; protected?: unknown } | null;
    return value?.type === "input-protected" && typeof value.protected === "boolean"
      ? value.protected
      : null;
  } catch {
    return null;
  }
}

/** Input a host can inject beyond absolute mouse position, button and wheel input. */
export const StreamPointerModeSchema = z.enum(["relative", "pen", "touch"]);
export type StreamPointerMode = z.infer<typeof StreamPointerModeSchema>;
export const StreamPointerModesSchema = z.array(StreamPointerModeSchema).max(3);

/** True when the host advertised the mode. Absent means unsupported. */
export function hostSupportsPointerMode(
  modes: readonly StreamPointerMode[] | undefined,
  mode: StreamPointerMode,
): boolean {
  return modes?.includes(mode) === true;
}

/** One relative event moves the pointer at most this far, in host pixels, on each axis. */
export const POINTER_RELATIVE_MAX_DELTA = 2048;
/** Pressure is 0..1024 so it fits both Windows pointer pressure and a pen's range. */
export const POINTER_PRESSURE_MAX = 1024;
/** Windows injects up to ten simultaneous synthetic touch contacts. */
export const TOUCH_MAX_CONTACTS = 10;
/**
 * Per session, per second, how many pointer motion events (relative motion, pen hover and move,
 * touch move) a host applies. Presses and lifts are never counted: dropping one would strand a
 * button or a contact. The viewer sends fewer, so the host limit only bounds a misbehaving peer.
 */
export const POINTER_MOTION_MAX_EVENTS_PER_SECOND = 500;

export const StreamHostCapabilitiesSchema = z.object({
  /** COMPAT(directInput): added 2026-11-26; absent engines receive input only from the daemon. */
  directInput: z.literal(true).optional(),
  /** COMPAT(liveBitrate): optional until 2027-04-23 and the supported engine floor advertises it. */
  liveBitrateUpdate: z.literal(true).optional(),
  encoders: z.array(StreamEncoderSchema).min(1).max(16),
  videoPreferences: z.array(StreamVideoPreferenceSchema).min(1).max(2).optional(),
  softwareFallback: z.boolean().optional(),
  /**
   * COMPAT(measuredEncoder): what Chromium last reported for this host's own video
   * encoder, read from WebRTC sender statistics. Absent until a stream has run and
   * the engine named its implementation. `encoders` stays the list a viewer may
   * request and a measurement never changes it.
   */
  measuredEncoder: z.enum(["hardware", "software"]).optional(),
  /** COMPAT(textInput): absent means committed text is unsupported. */
  textInput: z.boolean().optional(),
  nativeClipboard: z.boolean().optional(),
  /** COMPAT(nativeClipboardSync): absent hosts cannot skip concealed items or carry PNG images. */
  nativeClipboardSync: z.boolean().optional(),
  /** COMPAT(nativeSnapshot): absent engines cannot return a still frame (ADR-0158). */
  nativeSnapshot: z.boolean().optional(),
  /** COMPAT(agentDesktopControl): absent engines cannot apply agent input (ADR-0165). */
  nativeAgentInput: z.boolean().optional(),
  /** COMPAT(privacyCurtain): absent engines cannot hide the host's own screen. macOS only. */
  privacyCurtain: z.literal(true).optional(),
  /** COMPAT(projectTools): absent engines cannot receive resolved document launches. */
  appDocumentLaunch: z.boolean().optional(),
  maxWidth: z.number().int().min(320).max(7680).optional(),
  maxHeight: z.number().int().min(200).max(4320).optional(),
  /** COMPAT(frameRate): absent on hosts that do not honor per-session FPS caps. */
  maxFrameRate: z.number().int().min(15).max(120).optional(),
  /**
   * COMPAT(pointerSpace): added 2026-09-21. When `normalized`, the host maps
   * pointer events marked `space: "normalized"` into the capture window's
   * client rectangle. Absent means the host only accepts absolute screen
   * coordinates, so viewers must not send normalized pointer input.
   */
  pointerSpace: z.enum(["screen", "normalized"]).optional(),
  /**
   * COMPAT(pointerModes): absent means the host takes only absolute pointer input. A viewer
   * sends `pointer-relative`, `pen` or `touch` events only for a mode listed here, and the host
   * lists a mode only when this platform can inject it. It is advertised on the status reply and
   * never negotiated, so an older host that omits it simply gets absolute input.
   */
  pointerModes: StreamPointerModesSchema.optional(),
});
export type StreamHostCapabilities = z.infer<typeof StreamHostCapabilitiesSchema>;

export const StreamDenialCodeSchema = z.enum([
  "STREAM_ACCESS_DENIED",
  "STREAM_PAIRING_REQUIRED",
  "STREAM_REVOKED",
  "STREAM_SIBLING_DENIED",
  "STREAM_INPUT_DENIED",
  "STREAM_UNAVAILABLE",
  "STREAM_ENCODER_UNSUPPORTED",
  "STREAM_RESIZE_UNSUPPORTED",
  "STREAM_RESIZE_BUSY",
  "STREAM_RESIZE_FAILED",
  "STREAM_RESIZE_CHANGED",
]);
export type StreamDenialCode = z.infer<typeof StreamDenialCodeSchema>;

/** null restores the route-owned Automatic ceiling, without disabling congestion control. */
export const StreamBitrateKbpsSchema = z.number().int().min(1_000).max(50_000).nullable();
export const StreamBitrateResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("applied"),
    maxBitrateKbps: StreamBitrateKbpsSchema,
    /** Configured sender ceiling at acknowledgement, never measured throughput. */
    effectiveMaxBitrateKbps: z.number().int().min(1_000).max(50_000),
  }),
  z.object({
    status: z.literal("denied"),
    code: StreamDenialCodeSchema,
    reason: z.enum(["unsupported", "invalid", "busy", "failed", "unknown"]).optional(),
  }),
]);
export type StreamBitrateResult = z.infer<typeof StreamBitrateResultSchema>;

export const StreamInputEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: z.string().min(1).max(256) }).strict(),
  z.object({
    kind: z.literal("key"),
    key: z.string().min(1).max(64),
    down: z.boolean().optional(),
    /**
     * COMPAT(keyCode): added 2026-09-30; keep optional until 2027-09-30 and the
     * host floor includes the release that ships it. Physical `KeyboardEvent.code`
     * (for example `KeyA`, `ShiftLeft`, `NumpadEnter`, `IntlBackslash`), which is
     * layout- and modifier-independent. Absent means the peer keeps the original
     * key-name-only behavior, so an old host ignores it and an old viewer never
     * sends it. A host that understands codes maps them to its own physical key
     * table and otherwise ignores the field; it never guesses a key from it.
     */
    code: z
      .string()
      .min(1)
      .max(32)
      .regex(/^[A-Za-z][A-Za-z0-9]*$/)
      .optional(),
  }),
  z.object({
    kind: z.literal("pointer"),
    x: z.number().int().min(0).max(16384),
    y: z.number().int().min(0).max(16384),
    button: z.enum(["left", "middle", "right"]).optional(),
    down: z.boolean().optional(),
    /**
     * COMPAT(pointerSpace): added 2026-09-21. `normalized` means x/y are
     * 0..16384 fractions of the captured surface and the host maps them into
     * the capture window's client rectangle. Absent means absolute screen
     * pixels (the original behavior); a host that does not advertise
     * `pointerSpace: "normalized"` must be sent screen coordinates.
     */
    space: z.enum(["screen", "normalized"]).optional(),
  }),
  z.object({
    kind: z.literal("scroll"),
    dx: z.number().int().min(-4096).max(4096),
    dy: z.number().int().min(-4096).max(4096),
  }),
  /**
   * COMPAT(pointerModes): relative (captured) mouse. `dx`/`dy` are host pixels of movement since
   * the previous event; a button change carries zero movement and never moves the pointer. An
   * older host fails to parse the kind and ignores it, and a viewer only sends it when the host
   * advertised `relative`.
   */
  z.object({
    kind: z.literal("pointer-relative"),
    dx: z.number().int().min(-POINTER_RELATIVE_MAX_DELTA).max(POINTER_RELATIVE_MAX_DELTA),
    dy: z.number().int().min(-POINTER_RELATIVE_MAX_DELTA).max(POINTER_RELATIVE_MAX_DELTA),
    button: z.enum(["left", "middle", "right"]).optional(),
    down: z.boolean().optional(),
  }),
  /** COMPAT(pointerModes): one pen sample. Always normalized, as pen input never targets one app window. */
  z.object({
    kind: z.literal("pen"),
    phase: z.enum(["hover", "down", "move", "up", "leave", "cancel"]),
    x: z.number().int().min(0).max(16384),
    y: z.number().int().min(0).max(16384),
    space: z.literal("normalized"),
    pressure: z.number().int().min(0).max(POINTER_PRESSURE_MAX).optional(),
    tiltX: z.number().int().min(-90).max(90).optional(),
    tiltY: z.number().int().min(-90).max(90).optional(),
    barrel: z.boolean().optional(),
    eraser: z.boolean().optional(),
  }),
  /** COMPAT(pointerModes): one touch contact sample. `id` is the viewer's contact slot, 0..9. */
  z.object({
    kind: z.literal("touch"),
    phase: z.enum(["down", "move", "up", "cancel"]),
    id: z
      .number()
      .int()
      .min(0)
      .max(TOUCH_MAX_CONTACTS - 1),
    x: z.number().int().min(0).max(16384),
    y: z.number().int().min(0).max(16384),
    space: z.literal("normalized"),
    pressure: z.number().int().min(0).max(POINTER_PRESSURE_MAX).optional(),
  }),
]);
export type StreamInputEvent = z.infer<typeof StreamInputEventSchema>;

/** The input mode an event needs the host to support, or null for the original absolute kinds. */
export function pointerModeOfEvent(event: StreamInputEvent): StreamPointerMode | null {
  if (event.kind === "pointer-relative") return "relative";
  if (event.kind === "pen") return "pen";
  if (event.kind === "touch") return "touch";
  return null;
}

/**
 * True for events that repeat many times a second and are safe to drop. A press, a lift, a pen
 * leave and a cancel are never motion: losing one would leave a button or contact held.
 */
export function isPointerMotionEvent(event: StreamInputEvent): boolean {
  if (event.kind === "pointer-relative") return event.down === undefined;
  if (event.kind === "pen") return event.phase === "hover" || event.phase === "move";
  if (event.kind === "touch") return event.phase === "move";
  return false;
}

/** Validate all committed text before injection; preserve Unicode and normalize newlines only. */
export function normalizeStreamText(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 256) return null;
  let bytes = 0;
  for (let index = 0; index < raw.length; index += 1) {
    const unit = raw.charCodeAt(index);
    if ((unit < 32 && unit !== 10 && unit !== 13) || unit === 127) return null;
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = raw.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return null;
      bytes += 4;
    } else {
      if (unit >= 0xdc00 && unit <= 0xdfff) return null;
      if (unit < 128) bytes += 1;
      else if (unit < 2048) bytes += 2;
      else bytes += 3;
    }
    if (bytes > 1024) return null;
  }
  return raw.replace(/\r\n?/g, "\n");
}

/**
 * One ICE server for host and viewer peer connections. A host publishes its
 * configured STUN/TURN servers with a granted session so media can traverse
 * NAT; credentials are per-host configuration and never ambient.
 */
export const StreamIceServerSchema = z
  .object({
    urls: z.union([z.string().min(1).max(300), z.array(z.string().min(1).max(300)).min(1).max(8)]),
    username: z.string().max(200).optional(),
    credential: z.string().max(200).optional(),
  })
  .strict();
export type StreamIceServer = z.infer<typeof StreamIceServerSchema>;

/**
 * One bounded WebRTC signaling payload. SDP and candidates are session-scoped
 * and carry no credentials; a session that retires drops its signaling.
 */
export const StreamSignalSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("offer"), sdp: z.string().min(1).max(262_144) }),
  z.object({ kind: z.literal("answer"), sdp: z.string().min(1).max(262_144) }),
  z.object({
    kind: z.literal("candidate"),
    candidate: z.string().min(1).max(4096),
    sdpMid: z.string().max(256).optional(),
    sdpMLineIndex: z.number().int().min(0).max(1024).optional(),
    usernameFragment: z.string().max(256).optional(),
  }),
]);
export type StreamSignal = z.infer<typeof StreamSignalSchema>;

// --- Additive RPC schemas: dotted namespaces with `.request`/`.response`. ---

export const StreamAppsListRequestSchema = z.object({
  type: z.literal("stream.apps.list.request"),
  requestId: z.string().min(1).max(200),
});
export type StreamAppsListRequest = z.infer<typeof StreamAppsListRequestSchema>;

export const StreamAppsListResponseSchema = z.object({
  type: z.literal("stream.apps.list.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sources: z.array(StreamSourceSchema).max(64),
    encoders: z.array(StreamEncoderSchema).max(16),
    softwareFallback: z.boolean().optional(),
    /** COMPAT(frameRate): absent on older hosts. */
    maxFrameRate: z.number().int().min(15).max(120).optional(),
    /** COMPAT(pointerSpace): added 2026-09-21; see capabilities. */
    pointerSpace: z.enum(["screen", "normalized"]).optional(),
  }),
});
export type StreamAppsListResponse = z.infer<typeof StreamAppsListResponseSchema>;

export const StreamAppLaunchDocumentSchema = z
  .object({
    projectId: z.string().min(1).max(200),
    workspaceId: z.string().min(1).max(200).optional(),
    relativePath: z
      .string()
      .min(1)
      .max(4096)
      .refine(
        (value) =>
          !hasControlCharacters(value) &&
          !/^[\\/]|^[A-Za-z]:/.test(value) &&
          !value.split(/[\\/]/).some((part) => part === ".." || part === "." || part === ""),
      )
      .optional(),
  })
  .strict();
export type StreamAppLaunchDocument = z.infer<typeof StreamAppLaunchDocumentSchema>;

/** Host-only, resolved by the approved project gateway; never accepted from a viewer. */
export const StreamResolvedAppLaunchDocumentSchema = z
  .object({
    projectId: z.string().min(1).max(200),
    kind: z.enum(["project", "file"]),
    projectRoot: z
      .string()
      .min(1)
      .max(4096)
      .refine((value) => !hasControlCharacters(value)),
    absolutePath: z
      .string()
      .min(1)
      .max(4096)
      .refine((value) => !hasControlCharacters(value)),
  })
  .strict();
export type StreamResolvedAppLaunchDocument = z.infer<typeof StreamResolvedAppLaunchDocumentSchema>;

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => character.charCodeAt(0) < 32);
}

/** Starts only an owner-configured opaque source, optionally with an approved project file. */
export const StreamAppLaunchRequestSchema = z
  .object({
    type: z.literal("stream.apps.launch.request"),
    requestId: z.string().min(1).max(200),
    sourceId: StreamSourceIdSchema,
    document: StreamAppLaunchDocumentSchema.optional(),
  })
  .strict();
export const StreamAppLaunchResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("started") }),
  z.object({ status: z.literal("denied"), code: StreamDenialCodeSchema }),
]);
export type StreamAppLaunchResult = z.infer<typeof StreamAppLaunchResultSchema>;
export const StreamAppLaunchResponseSchema = z.object({
  type: z.literal("stream.apps.launch.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamAppLaunchResultSchema,
  }),
});

export const StreamSessionOpenRequestSchema = z.object({
  type: z.literal("stream.session.open.request"),
  requestId: z.string().min(1).max(200),
  sourceId: StreamSourceIdSchema,
  grant: StreamGrantSchema,
  requestedEncoder: StreamEncoderSchema.optional(),
  maxWidth: z.number().int().min(320).max(7680).optional(),
  maxHeight: z.number().int().min(200).max(4320).optional(),
  maxBitrateKbps: z.number().int().min(100).max(200000).optional(),
  maxFrameRate: z.number().int().min(15).max(120).optional(),
});
export type StreamSessionOpenRequest = z.infer<typeof StreamSessionOpenRequestSchema>;

export const StreamSessionOpenResultSchema = z.discriminatedUnion("status", [
  z.object({
    liveBitrateUpdate: z.literal(true).optional(),
    status: z.literal("opened"),
    textInput: z.boolean().optional(),
    /** COMPAT(directInput): this session opens a direct input channel. */
    directInput: z.literal(true).optional(),
    /** COMPAT(appWindowSize): beta.62; keep optional until 2027-09-29 and the host floor includes beta.62. */
    windowResize: z.boolean().optional(),
    sessionId: z.string().min(1).max(200),
    sourceId: StreamSourceIdSchema,
    grant: StreamGrantSchema,
    encoder: StreamEncoderSchema,
    softwareFallback: z.boolean().optional(),
    /** Opaque join token minted host-side. Never a credential. */
    transport: z.string().min(1).max(512).optional(),
    /** COMPAT(pointerSpace): added 2026-09-21; see capabilities. */
    pointerSpace: z.enum(["screen", "normalized"]).optional(),
    /** COMPAT(streamIce): added 2026-09-21; see the session descriptor. */
    iceServers: z.array(StreamIceServerSchema).max(8).optional(),
  }),
  z.object({
    status: z.literal("denied"),
    code: StreamDenialCodeSchema,
  }),
]);
export type StreamSessionOpenResult = z.infer<typeof StreamSessionOpenResultSchema>;

export const StreamSessionOpenResponseSchema = z.object({
  type: z.literal("stream.session.open.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamSessionOpenResultSchema,
  }),
});
export type StreamSessionOpenResponse = z.infer<typeof StreamSessionOpenResponseSchema>;

export const StreamSessionStopRequestSchema = z.object({
  type: z.literal("stream.session.stop.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
});
export type StreamSessionStopRequest = z.infer<typeof StreamSessionStopRequestSchema>;

export const StreamSessionStopResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("stopped") }),
  z.object({ status: z.literal("denied"), code: StreamDenialCodeSchema }),
]);
export type StreamSessionStopResult = z.infer<typeof StreamSessionStopResultSchema>;

export const StreamSessionStopResponseSchema = z.object({
  type: z.literal("stream.session.stop.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamSessionStopResultSchema,
  }),
});
export type StreamSessionStopResponse = z.infer<typeof StreamSessionStopResponseSchema>;

export const StreamSessionInputRequestSchema = z.object({
  type: z.literal("stream.session.input.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  event: StreamInputEventSchema,
});
export type StreamSessionInputRequest = z.infer<typeof StreamSessionInputRequestSchema>;

export const StreamSessionInputResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("accepted") }),
  z.object({ status: z.literal("denied"), code: StreamDenialCodeSchema }),
]);
export type StreamSessionInputResult = z.infer<typeof StreamSessionInputResultSchema>;

export const StreamSessionInputResponseSchema = z.object({
  type: z.literal("stream.session.input.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamSessionInputResultSchema,
  }),
});
export type StreamSessionInputResponse = z.infer<typeof StreamSessionInputResponseSchema>;

/** Logical client-area dimensions, independent of video capture/encoding quality. */
export const StreamWindowSizeRequestSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("resize"),
      width: z.number().int().min(160).max(7680),
      height: z.number().int().min(160).max(7680),
    })
    .strict(),
  z.object({ kind: z.literal("restore") }).strict(),
]);
export type StreamWindowSizeRequest = z.infer<typeof StreamWindowSizeRequestSchema>;

export const StreamWindowSizeResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("applied"),
    width: z.number().int().min(1).max(32768),
    height: z.number().int().min(1).max(32768),
  }),
  z.object({ status: z.literal("denied"), code: StreamDenialCodeSchema }),
]);
export type StreamWindowSizeResult = z.infer<typeof StreamWindowSizeResultSchema>;

export const StreamSessionResizeRequestSchema = z.object({
  type: z.literal("stream.session.resize.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  size: StreamWindowSizeRequestSchema,
});
export type StreamSessionResizeRequest = z.infer<typeof StreamSessionResizeRequestSchema>;

export const StreamSessionResizeResponseSchema = z.object({
  type: z.literal("stream.session.resize.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamWindowSizeResultSchema,
  }),
});
export type StreamSessionResizeResponse = z.infer<typeof StreamSessionResizeResponseSchema>;

/**
 * Viewer -> daemon: one WebRTC signal for an already-open session. The daemon
 * routes it to the owning engine only; the answer acknowledges routing, not
 * the engine's ICE state.
 */
export const StreamSessionSignalRequestSchema = z.object({
  type: z.literal("stream.session.signal.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  signal: StreamSignalSchema,
});
export type StreamSessionSignalRequest = z.infer<typeof StreamSessionSignalRequestSchema>;

export const StreamSessionSignalResponseSchema = z.object({
  type: z.literal("stream.session.signal.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    accepted: z.boolean(),
  }),
});
export type StreamSessionSignalResponse = z.infer<typeof StreamSessionSignalResponseSchema>;

/** Daemon -> viewer: the host's offer or ICE candidates for the session. */
export const StreamSessionSignalMessageSchema = z.object({
  type: z.literal("stream.session.signal"),
  payload: z.object({
    sessionId: z.string().min(1).max(200),
    signal: StreamSignalSchema,
  }),
});
export type StreamSessionSignalMessage = z.infer<typeof StreamSessionSignalMessageSchema>;

// --- Engine contract (host and client sides). Control plane stays engine-agnostic. ---

export interface StreamSessionDescriptor {
  liveBitrateUpdate?: true;
  sessionId: string;
  sourceId: string;
  grant: StreamGrant;
  /** COMPAT(textInput): explicit host support for bounded committed text. */
  textInput?: boolean;
  /** COMPAT(directInput): this session opens a direct input channel. */
  directInput?: true;
  /** COMPAT(appWindowSize): beta.62; keep optional until 2027-09-29 and the host floor includes beta.62. */
  windowResize?: boolean;
  encoder: StreamEncoder;
  /** Set when the host negotiated down to software encoding. */
  softwareFallback?: boolean;
  /** Opaque join token; the client never interprets it. */
  transport?: string;
  /** COMPAT(pointerSpace): added 2026-09-21; see capabilities. */
  pointerSpace?: "screen" | "normalized";
  /** COMPAT(streamIce): added 2026-09-21. Host-configured STUN/TURN servers. */
  iceServers?: StreamIceServer[];
}

export interface StreamOpenOptions {
  deviceId: string;
  /** Unpaired devices are denied before any source or grant check. */
  paired: boolean;
  sourceId: string;
  grant: StreamGrant;
  /** Whole-desktop only. An older viewer receives video-only unless it opts in. */
  systemAudio?: boolean;
  videoPreference?: StreamVideoPreference;
  requestedEncoder?: StreamEncoder;
  maxWidth?: number;
  maxHeight?: number;
  maxBitrateKbps?: number;
  maxFrameRate?: number;
  /** Whole-desktop control only: the viewer can send input over the media peer. */
  directInput?: boolean;
}

export type StreamOpenOutcome =
  | { status: "opened"; session: StreamSessionDescriptor }
  | { status: "denied"; code: StreamDenialCode };

export type StreamInputOutcome =
  | { status: "accepted" }
  | { status: "denied"; code: StreamDenialCode };

/**
 * Host side: owns enumeration, capability probe, session lifecycle, and
 * grant enforcement. Implementations must deny input on view-only sessions
 * host-side.
 */
export interface StreamEngineHost {
  launchSource?(
    sourceId: string,
    document?: StreamResolvedAppLaunchDocument,
  ): Promise<StreamAppLaunchResult>;
  listSources(): StreamSource[];
  getCapabilities(): StreamHostCapabilities;
  openSession(options: StreamOpenOptions): StreamOpenOutcome;
  closeSession(sessionId: string): void;
  /** Revocation tears down every session for the device. */
  revokeDevice(deviceId: string): void;
  revokeSession(sessionId: string): void;
  getSession(sessionId: string): StreamSessionDescriptor | null;
  sessionOwner(sessionId: string): string | null;
  sendInput(sessionId: string, event: StreamInputEvent): StreamInputOutcome;
  /** Optional for old engines. Never applies to whole-desktop screen sessions. */
  resizeSession?(sessionId: string, size: StreamWindowSizeRequest): Promise<StreamWindowSizeResult>;
  /**
   * Routes one WebRTC signal to the session's capture. Returns false when the
   * session is unknown or the engine has no signaling transport, so callers
   * fail closed instead of buffering signals for a session that cannot use them.
   */
  signalSession(sessionId: string, signal: StreamSignal): boolean;
}

/**
 * Client side: attaches to a host-opened session and renders frames.
 * Phase A mock echoes input counts; Phase C replaces the surface with a
 * decoder while keeping this shape.
 */
export interface StreamEngineClient {
  attach(session: StreamSessionDescriptor): void;
  detach(): void;
  currentSession(): StreamSessionDescriptor | null;
  sendInput(event: StreamInputEvent): StreamInputOutcome;
  /** Mock frame counter proving launcher -> token -> frames -> teardown flow. */
  framesReceived(): number;
}

export interface StreamEngine {
  host: StreamEngineHost;
  createClient(deviceId: string, paired: boolean): StreamEngineClient;
}
