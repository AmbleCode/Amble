import { z } from "zod";
import {
  StreamDenialCodeSchema,
  StreamIceServerSchema,
  StreamInputEventSchema,
  StreamPointerModesSchema,
  StreamSignalSchema,
  StreamVideoPreferenceSchema,
  StreamBitrateKbpsSchema,
  StreamBitrateResultSchema,
} from "./remote-desktop.js";
import {
  NATIVE_CLIPBOARD_IMAGE_MAX_BASE64,
  isValidNativeClipboardPng,
} from "./native-clipboard-image.js";

/**
 * Whole-desktop control plane (owner sign-off 2026-09-21, R7).
 *
 * This is a separate permissioned path from the per-app `stream.*` contract in
 * `remote-desktop.ts`. It deliberately does NOT add a `kind` value to
 * `StreamSourceKindSchema`: an old client validates that enum and would fail on
 * an unknown value, so a whole-desktop source is carried by new message types
 * instead. Old clients ignore these types and never see a desktop.
 *
 * Decisions recorded with the sign-off, updated 2026-09-22:
 * - Native whole-desktop uses a selected Electron screen source, WebRTC and
 *   Amble-owned OS input. No RDP/VNC server or guacd is required.
 * - Saved external Guacamole RDP/VNC gateways remain an explicit compatibility
 *   path. Paired clients carry bounded messages over existing authentication.
 * - Owner/account and developer authority reuse existing connection access. A host
 *   admits only one developer desktop session at a time. App-only viewers have no
 *   desktop access. Revocation or transport detach stops the affected session.
 */

// Gate once on `server_info.features.streamWholeDesktop` before using any
// `stream.desktop.*` RPC. An old daemon omits the flag; an old app ignores
// these message types.
// COMPAT(streamWholeDesktop): added 2026-09-21; remove the gate after
// 2027-03-21 once the supported host floor advertises whole-desktop.
export const STREAM_WHOLE_DESKTOP_FEATURE = "streamWholeDesktop" as const;

/**
 * Native is the selected Electron screen path. RDP/VNC identify saved external
 * Guacamole gateway sessions. This enum belongs only to new desktop messages;
 * existing per-app source values remain unchanged for older peers.
 */
export const StreamDesktopProtocolSchema = z.enum(["native", "rdp", "vnc"]);
export type StreamDesktopProtocol = z.infer<typeof StreamDesktopProtocolSchema>;

/** Host enumerated screens; ids are opaque and never accepted as raw capture handles. */
export const StreamDesktopScreenSchema = z.object({
  id: z.string().min(1).max(200),
  label: z.string().min(1).max(200),
  width: z.number().int().min(1).max(16384),
  height: z.number().int().min(1).max(16384),
  /** Measured OS display cadence; absent when unavailable or on older hosts. */
  refreshHz: z.number().min(1).max(1000).optional(),
  /** Absent on older hosts and physical screens. Never inferred from a label. */
  kind: z.literal("virtual").optional(),
});
export type StreamDesktopScreen = z.infer<typeof StreamDesktopScreenSchema>;

/** An optional, host-advertised mode. Requests must match one advertised mode. */
export const StreamVirtualDisplayModeSchema = z
  .object({
    width: z.number().int().min(640).max(3840),
    height: z.number().int().min(480).max(2160),
    refreshHz: z.number().int().min(30).max(60),
  })
  .strict();
export type StreamVirtualDisplayMode = z.infer<typeof StreamVirtualDisplayModeSchema>;

/** Separate shape keeps legacy named-mode bounds and older-peer parsing unchanged. */
export const StreamVirtualDisplayCustomModeSchema = z
  .object({
    kind: z.literal("custom"),
    width: z.number().int().min(320).max(7680),
    height: z.number().int().min(200).max(7680),
    refreshHz: z.number().int().min(30).max(240),
  })
  .strict()
  .refine(
    (mode) => mode.width * mode.height <= 16_777_216,
    "Virtual screen exceeds the pixel limit",
  );
export type StreamVirtualDisplayCustomMode = z.infer<typeof StreamVirtualDisplayCustomModeSchema>;

export const StreamVirtualDisplayCustomCapabilitySchema = z
  .object({
    minWidth: z.number().int().min(320).max(7680),
    maxWidth: z.number().int().min(320).max(7680),
    minHeight: z.number().int().min(200).max(7680),
    maxHeight: z.number().int().min(200).max(7680),
    maxPixels: z.number().int().min(64_000).max(16_777_216),
    refreshHz: z.literal(60),
  })
  .strict()
  .refine((value) => value.minWidth <= value.maxWidth && value.minHeight <= value.maxHeight);
export type StreamVirtualDisplayCustomCapability = z.infer<
  typeof StreamVirtualDisplayCustomCapabilitySchema
>;

export const STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS: StreamVirtualDisplayCustomCapability = {
  minWidth: 320,
  maxWidth: 7680,
  minHeight: 200,
  maxHeight: 7680,
  maxPixels: 16_777_216,
  refreshHz: 60,
};

/** Separate capability preserves older clients' strict 60 Hz custom-size schema. */
export const StreamVirtualDisplayCustomRefreshCapabilitySchema = z
  .object({ minHz: z.number().int().min(30).max(240), maxHz: z.number().int().min(30).max(240) })
  .strict()
  .refine((value) => value.minHz <= value.maxHz);
export type StreamVirtualDisplayCustomRefreshCapability = z.infer<
  typeof StreamVirtualDisplayCustomRefreshCapabilitySchema
>;
export const STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS: StreamVirtualDisplayCustomRefreshCapability =
  {
    minHz: 30,
    maxHz: 240,
  };

/** A compositor-selected size is available only when the host explicitly advertises it. */
export const StreamVirtualDisplaySelectionSchema = z.union([
  StreamVirtualDisplayModeSchema,
  StreamVirtualDisplayCustomModeSchema,
  z.object({ kind: z.literal("automatic") }).strict(),
]);
export type StreamVirtualDisplaySelection = z.infer<typeof StreamVirtualDisplaySelectionSchema>;

export const StreamVirtualDisplayCapabilitySchema = z.object({
  state: z.enum(["ready", "setup-required", "unsupported"]),
  reason: z
    .enum([
      "platform-unsupported",
      "adapter-unavailable",
      "permission-required",
      "engine-disconnected",
      "capture-unavailable",
    ])
    .optional(),
  modes: z.array(StreamVirtualDisplayModeSchema).max(8),
  /** COMPAT(streamVirtualAuto): omitted for older peers and fixed-mode adapters. */
  automaticMode: z.literal(true).optional(),
  /** COMPAT(virtualCustom): absent on older hosts/helpers; never infer support from OS. */
  customMode: StreamVirtualDisplayCustomCapabilitySchema.optional(),
  /** COMPAT(virtualCustomRefresh): request non-60 Hz custom modes only when advertised. */
  customRefreshRate: StreamVirtualDisplayCustomRefreshCapabilitySchema.optional(),
  maxDisplays: z.literal(1),
  /** Present only for a display created and still owned by this Amble engine. */
  activeScreenId: z.string().min(1).max(200).optional(),
  /** Status-only: true only for the creator's authenticated connection. */
  canRemove: z.boolean().optional(),
});
export type StreamVirtualDisplayCapability = z.infer<typeof StreamVirtualDisplayCapabilitySchema>;

/** Shared admission for the advertised fixed, automatic and custom choices. */
export function supportsVirtualDisplaySelection(
  capability:
    | Pick<
        StreamVirtualDisplayCapability,
        "modes" | "automaticMode" | "customMode" | "customRefreshRate"
      >
    | undefined,
  selection: StreamVirtualDisplaySelection,
): boolean {
  if (!capability) return false;
  if ("kind" in selection) {
    if (selection.kind === "automatic") return capability.automaticMode === true;
    const bounds = capability.customMode;
    return Boolean(
      bounds &&
      StreamVirtualDisplayCustomModeSchema.safeParse(selection).success &&
      selection.width >= bounds.minWidth &&
      selection.width <= bounds.maxWidth &&
      selection.height >= bounds.minHeight &&
      selection.height <= bounds.maxHeight &&
      selection.width * selection.height <= bounds.maxPixels &&
      (selection.refreshHz === bounds.refreshHz ||
        (capability.customRefreshRate &&
          selection.refreshHz >= capability.customRefreshRate.minHz &&
          selection.refreshHz <= capability.customRefreshRate.maxHz)),
    );
  }
  return capability.modes.some(
    (mode) =>
      mode.width === selection.width &&
      mode.height === selection.height &&
      mode.refreshHz === selection.refreshHz,
  );
}

/**
 * Desktop access grant, deliberately separate from the per-app
 * `StreamGrantSchema` ("view"/"control") so an app grant can never open a
 * desktop and a desktop grant can never open an app. "desktop-view" denies all
 * input; "desktop-control" allows it. The host enforces this on its own
 * desktop path, not by relabeling a per-app grant.
 */
export const StreamDesktopGrantSchema = z.enum(["desktop-view", "desktop-control"]);
export type StreamDesktopGrant = z.infer<typeof StreamDesktopGrantSchema>;

/**
 * Why whole-desktop is not available. Legacy gateway-specific reasons are
 * retained for saved external RDP/VNC connections.
 */
export const StreamDesktopUnavailableReasonSchema = z.enum([
  "guacd-missing",
  "guacd-version-unsupported",
  "server-disabled",
  "target-unreachable",
  "credentials-missing",
  "not-configured",
  "platform-unsupported",
  "access-denied",
  "host-offline",
]);
export type StreamDesktopUnavailableReason = z.infer<typeof StreamDesktopUnavailableReasonSchema>;

export const StreamDesktopAvailabilitySchema = z.object({
  /**
   * COMPAT(privacyCurtain): present only when this host can hide its own screen and its owner has
   * allowed it. Absence means the control is not shown; older viewers ignore the field.
   */
  privacyCurtain: z.literal(true).optional(),
  /** COMPAT(liveBitrate): only the new bitrate RPC is dynamic; other quality changes reconnect. */
  liveBitrateUpdate: z.literal(true).optional(),
  available: z.boolean(),
  /** Present only when available; the protocol the host actually detected. */
  protocol: StreamDesktopProtocolSchema.nullable(),
  /** Present only when unavailable. */
  reason: StreamDesktopUnavailableReasonSchema.nullable(),
  /** The host-approved presentation mode for this authenticated connection. */
  grant: StreamDesktopGrantSchema.optional(),
  busy: z.boolean().optional(),
  screens: z.array(StreamDesktopScreenSchema).max(16).optional(),
  /** COMPAT(streamVirtualDisplay): absent on older peers and unsupported hosts. */
  virtualDisplay: StreamVirtualDisplayCapabilitySchema.optional(),
  /** New clients can distinguish a missing native capture bridge from legacy gateway setup. */
  nativeClipboard: z.boolean().optional(),
  /** The host can skip concealed items and carry PNG images for automatic sync. */
  nativeClipboardSync: z.boolean().optional(),
  nativeHostState: z.enum(["registered", "disconnected", "no-screens"]).optional(),
  /** Supports explicit system-audio opt-in; absence keeps the legacy request shape. */
  /** COMPAT(directInput): this host can take input over the media peer (ADR-0336). */
  directInput: z.literal(true).optional(),
  /** COMPAT(pointerModes): relative mouse, pen and touch this host can inject; absent means none. */
  pointerModes: StreamPointerModesSchema.optional(),
  systemAudio: z.boolean().optional(),
  /** Native capture quality is selected when opening; changing it reconnects. */
  quality: z
    .object({
      maxBitrateKbps: z.literal(50_000),
      maxFrameRate: z.literal(120).optional(),
      videoPreferences: z.array(StreamVideoPreferenceSchema).min(1).max(2).optional(),
      dynamic: z.literal(false),
    })
    .optional(),
});
export type StreamDesktopAvailability = z.infer<typeof StreamDesktopAvailabilitySchema>;

export const StreamDesktopStatusRequestSchema = z.object({
  type: z.literal("stream.desktop.status.request"),
  requestId: z.string().min(1).max(200),
});
export type StreamDesktopStatusRequest = z.infer<typeof StreamDesktopStatusRequestSchema>;

export const StreamDesktopStatusResponseSchema = z.object({
  type: z.literal("stream.desktop.status.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    availability: StreamDesktopAvailabilitySchema,
    activeSessions: z.number().int().min(0).max(8).optional(),
  }),
});
export type StreamDesktopStatusResponse = z.infer<typeof StreamDesktopStatusResponseSchema>;

export const StreamDesktopOpenRequestSchema = z.object({
  type: z.literal("stream.desktop.open.request"),
  requestId: z.string().min(1).max(200),
  grant: StreamDesktopGrantSchema,
  videoPreference: StreamVideoPreferenceSchema.optional(),
  screenId: z.string().min(1).max(200).optional(),
  mode: z.enum(["native", "legacy"]).optional(),
  /** COMPAT(desktopAudio): added 2026-10-02; keep video-only absence until 2027-04-02 and the client floor supports multiple tracks. */
  systemAudio: z.boolean().optional(),
  /** COMPAT(directInput): added 2026-11-26; this viewer can send input over the media peer. */
  directInput: z.literal(true).optional(),
  maxWidth: z.number().int().min(320).max(7680).optional(),
  maxHeight: z.number().int().min(200).max(4320).optional(),
  /** Native WebRTC sender cap. Older hosts omit `availability.quality`. */
  maxBitrateKbps: z.number().int().min(1_000).max(50_000).optional(),
  maxFrameRate: z.number().int().min(15).max(120).optional(),
});
export type StreamDesktopOpenRequest = z.infer<typeof StreamDesktopOpenRequestSchema>;

export const StreamDesktopSessionSchema = z.object({
  /** Negotiated for this capture; absence keeps the existing reconnect workflow. */
  liveBitrateUpdate: z.literal(true).optional(),
  sessionId: z.string().min(1).max(200),
  protocol: StreamDesktopProtocolSchema,
  grant: StreamDesktopGrantSchema,
  clipboard: z.boolean().optional(),
  /** Explicit owner requests only; absence disables native clipboard. */
  nativeClipboard: z.boolean().optional(),
  /** Negotiated for this capture; absence means no automatic sync or images. */
  nativeClipboardSync: z.boolean().optional(),
  /** COMPAT(textInput): captured native adapter support; absent means false. */
  textInput: z.boolean().optional(),
  /** The host opens a direct input channel; absence sends input through the daemon. */
  directInput: z.literal(true).optional(),
  screenId: z.string().min(1).max(200).optional(),
  iceServers: z.array(StreamIceServerSchema).max(8).optional(),
  /**
   * Opaque join token for the local desktop transport (loopback guacd
   * initially). The client never interprets it; a later tunnel replaces it
   * without changing this shape.
   */
  transport: z.string().min(1).max(512).optional(),
});
export type StreamDesktopSession = z.infer<typeof StreamDesktopSessionSchema>;

export const StreamDesktopBitrateRequestSchema = z.object({
  type: z.literal("stream.desktop.bitrate.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  maxBitrateKbps: StreamBitrateKbpsSchema,
});
export const StreamDesktopBitrateResponseSchema = z.object({
  type: z.literal("stream.desktop.bitrate.response"),
  payload: z.object({ requestId: z.string().min(1).max(200), result: StreamBitrateResultSchema }),
});

export const StreamDesktopPrivacyCurtainActionSchema = z.enum(["engage", "release", "status"]);
export type StreamDesktopPrivacyCurtainAction = z.infer<
  typeof StreamDesktopPrivacyCurtainActionSchema
>;
/** COMPAT(privacyCurtain): a person-only request; no agent message carries it. */
export const StreamDesktopPrivacyCurtainRequestSchema = z.object({
  type: z.literal("stream.desktop.privacy-curtain.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  action: StreamDesktopPrivacyCurtainActionSchema,
});
export const StreamDesktopPrivacyCurtainResultSchema = z.discriminatedUnion("status", [
  /** `active` is whether this host's screen is covered right now. */
  z.object({ status: z.literal("applied"), active: z.boolean() }),
  z.object({
    status: z.literal("denied"),
    code: StreamDenialCodeSchema,
    reason: z.enum(["unsupported", "disabled", "unavailable", "unknown"]).optional(),
  }),
]);
export type StreamDesktopPrivacyCurtainResult = z.infer<
  typeof StreamDesktopPrivacyCurtainResultSchema
>;
export const StreamDesktopPrivacyCurtainResponseSchema = z.object({
  type: z.literal("stream.desktop.privacy-curtain.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamDesktopPrivacyCurtainResultSchema,
  }),
});

/**
 * Reuses the shared denial codes so no existing enum grows. A view-only desktop
 * is `STREAM_INPUT_DENIED`; missing access is `STREAM_ACCESS_DENIED`; an absent
 * transport is `STREAM_UNAVAILABLE`; revocation is `STREAM_REVOKED`.
 */
export const StreamDesktopOpenResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("opened"), session: StreamDesktopSessionSchema }),
  z.object({
    status: z.literal("denied"),
    code: z.union([StreamDenialCodeSchema, z.literal("STREAM_DESKTOP_BUSY")]),
  }),
]);
export type StreamDesktopOpenResult = z.infer<typeof StreamDesktopOpenResultSchema>;

export const StreamDesktopOpenResponseSchema = z.object({
  type: z.literal("stream.desktop.open.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamDesktopOpenResultSchema,
  }),
});
export type StreamDesktopOpenResponse = z.infer<typeof StreamDesktopOpenResponseSchema>;

export const StreamDesktopStopRequestSchema = z.object({
  type: z.literal("stream.desktop.stop.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
});
export type StreamDesktopStopRequest = z.infer<typeof StreamDesktopStopRequestSchema>;

export const StreamDesktopStopResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("stopped") }),
  z.object({ status: z.literal("denied"), code: StreamDenialCodeSchema }),
]);
export type StreamDesktopStopResult = z.infer<typeof StreamDesktopStopResultSchema>;

export const StreamDesktopStopResponseSchema = z.object({
  type: z.literal("stream.desktop.stop.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamDesktopStopResultSchema,
  }),
});
export type StreamDesktopStopResponse = z.infer<typeof StreamDesktopStopResponseSchema>;

/** Creating/removing a display changes host OS state, so these RPCs are owner-only. */
export const StreamDesktopVirtualCreateRequestSchema = z.object({
  type: z.literal("stream.desktop.virtual.create.request"),
  requestId: z.string().min(1).max(200),
  mode: StreamVirtualDisplaySelectionSchema,
});
export type StreamDesktopVirtualCreateRequest = z.infer<
  typeof StreamDesktopVirtualCreateRequestSchema
>;

export const StreamDesktopVirtualDenialSchema = z.object({
  status: z.literal("denied"),
  code: z.union([StreamDenialCodeSchema, z.literal("STREAM_DESKTOP_BUSY")]),
  reason: z
    .enum(["not-ready", "invalid-mode", "busy", "create-failed", "remove-failed", "not-owned"])
    .optional(),
});
export type StreamDesktopVirtualDenial = z.infer<typeof StreamDesktopVirtualDenialSchema>;

export const StreamVirtualDisplayCreateResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("created"), screenId: z.string().min(1).max(200) }),
  StreamDesktopVirtualDenialSchema,
]);
export type StreamVirtualDisplayCreateResult = z.infer<
  typeof StreamVirtualDisplayCreateResultSchema
>;

export const StreamDesktopVirtualCreateResponseSchema = z.object({
  type: z.literal("stream.desktop.virtual.create.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamVirtualDisplayCreateResultSchema,
  }),
});
export type StreamDesktopVirtualCreateResponse = z.infer<
  typeof StreamDesktopVirtualCreateResponseSchema
>;

export const StreamDesktopVirtualRemoveRequestSchema = z.object({
  type: z.literal("stream.desktop.virtual.remove.request"),
  requestId: z.string().min(1).max(200),
  screenId: z.string().min(1).max(200),
});
export type StreamDesktopVirtualRemoveRequest = z.infer<
  typeof StreamDesktopVirtualRemoveRequestSchema
>;

export const StreamVirtualDisplayRemoveResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("removed") }),
  StreamDesktopVirtualDenialSchema,
]);
export type StreamVirtualDisplayRemoveResult = z.infer<
  typeof StreamVirtualDisplayRemoveResultSchema
>;

export const StreamDesktopVirtualRemoveResponseSchema = z.object({
  type: z.literal("stream.desktop.virtual.remove.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: StreamVirtualDisplayRemoveResultSchema,
  }),
});
export type StreamDesktopVirtualRemoveResponse = z.infer<
  typeof StreamDesktopVirtualRemoveResponseSchema
>;

/** Optional gateway setup. Only the local host owner can read or change it. */
export const DesktopGatewayConfigSchema = z
  .object({
    enabled: z.boolean(),
    protocol: z.enum(["rdp", "vnc"]),
    guacdPort: z.number().int().min(1).max(65535),
    // guacd itself is always loopback. Docker needs this alias to reach its host.
    targetHost: z.enum(["127.0.0.1", "::1", "host.docker.internal"]),
    targetPort: z.number().int().min(1).max(65535),
    username: z.string().max(256),
    domain: z.string().max(256),
    ignoreCertificate: z.boolean(),
    clipboard: z.boolean(),
  })
  .strict();
export type DesktopGatewayConfig = z.infer<typeof DesktopGatewayConfigSchema>;

export const StreamDesktopConfigureRequestSchema = z.object({
  type: z.literal("stream.desktop.configure.request"),
  requestId: z.string().min(1).max(200),
  config: DesktopGatewayConfigSchema,
  /** Omitted retains the saved secret; empty deletes it. Never returned. */
  password: z.string().max(4096).optional(),
});
export const StreamDesktopConfigureResponseSchema = z.object({
  type: z.literal("stream.desktop.configure.response"),
  payload: z.object({ requestId: z.string(), saved: z.boolean() }),
});
export const StreamDesktopConfigRequestSchema = z.object({
  type: z.literal("stream.desktop.config.request"),
  requestId: z.string().min(1).max(200),
});
export const StreamDesktopConfigResponseSchema = z.object({
  type: z.literal("stream.desktop.config.response"),
  payload: z.object({
    requestId: z.string(),
    config: DesktopGatewayConfigSchema,
    hasPassword: z.boolean(),
  }),
});

/** Complete, length-bounded Guacamole instructions, never a URL or raw socket. */
export const DesktopInstructionsSchema = z
  .array(z.array(z.string().max(60_000)).min(1).max(32))
  .min(1)
  .max(128)
  .refine((batch) => JSON.stringify(batch).length <= 65_536);
export type DesktopInstructions = z.infer<typeof DesktopInstructionsSchema>;
export const StreamDesktopConnectRequestSchema = z.object({
  type: z.literal("stream.desktop.connect.request"),
  sessionId: z.string().min(1).max(200),
  transport: z.string().min(1).max(512),
});
export const StreamDesktopInputRequestSchema = z.object({
  type: z.literal("stream.desktop.input.request"),
  sessionId: z.string().min(1).max(200),
  instructions: DesktopInstructionsSchema,
});
export const StreamDesktopDataSchema = z.object({
  type: z.literal("stream.desktop.data"),
  payload: z.object({ sessionId: z.string(), instructions: DesktopInstructionsSchema }),
});
export const StreamDesktopEndedSchema = z.object({
  type: z.literal("stream.desktop.ended"),
  payload: z.object({ sessionId: z.string(), code: StreamDenialCodeSchema }),
});

/** Native desktop media and input use the same bounded WebRTC shapes as app streaming. */
export const StreamDesktopSignalRequestSchema = z.object({
  type: z.literal("stream.desktop.signal.request"),
  sessionId: z.string().min(1).max(200),
  signal: StreamSignalSchema,
});
export const StreamDesktopSignalSchema = z.object({
  type: z.literal("stream.desktop.signal"),
  payload: z.object({ sessionId: z.string().min(1).max(200), signal: StreamSignalSchema }),
});
export const StreamDesktopNativeInputRequestSchema = z.object({
  type: z.literal("stream.desktop.native-input.request"),
  sessionId: z.string().min(1).max(200),
  event: StreamInputEventSchema,
});

/** Plain text only, preserving CRLF and tabs; bounded before any OS dispatch. */
export const NATIVE_CLIPBOARD_MAX_BYTES = 65_536;
export function isValidNativeClipboardText(text: unknown): text is string {
  if (typeof text !== "string" || text.length > NATIVE_CLIPBOARD_MAX_BYTES || text.includes("\0"))
    return false;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(++i);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return new TextEncoder().encode(text).byteLength <= NATIVE_CLIPBOARD_MAX_BYTES;
}
export const NativeClipboardTextSchema = z
  .string()
  .max(NATIVE_CLIPBOARD_MAX_BYTES)
  .refine(isValidNativeClipboardText);
/**
 * One still frame of a native screen for an Owner-approved agent session (ADR-0158). The ceiling is on the
 * base64 text so a hostile or buggy engine cannot make the daemon buffer an unbounded reply.
 */
export const NATIVE_SNAPSHOT_MAX_BASE64_BYTES = 2_000_000;
export const NativeSnapshotUnavailableReasonSchema = z.enum([
  "permission",
  "locked",
  "no-source",
  "failed",
  "too-large",
]);
export type NativeSnapshotUnavailableReason = z.infer<typeof NativeSnapshotUnavailableReasonSchema>;
export const NativeSnapshotResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("image"),
    format: z.literal("jpeg"),
    base64: z.string().min(1).max(NATIVE_SNAPSHOT_MAX_BASE64_BYTES),
    width: z.number().int().min(1).max(7680),
    height: z.number().int().min(1).max(4320),
    capturedAtMs: z.number().int().nonnegative(),
  }),
  z.object({ status: z.literal("denied"), code: StreamDenialCodeSchema }),
  z.object({ status: z.literal("unavailable"), reason: NativeSnapshotUnavailableReasonSchema }),
]);
export type NativeSnapshotResult = z.infer<typeof NativeSnapshotResultSchema>;
/** A PNG as base64, checked structurally and against size, side and pixel ceilings. */
export const NativeClipboardPngSchema = z
  .string()
  .min(1)
  .max(NATIVE_CLIPBOARD_IMAGE_MAX_BASE64)
  .refine(isValidNativeClipboardPng);
/**
 * Extra, optional fields on a clipboard request. `sync`/`images` ask the host for whatever changed kind of
 * content is there (text or PNG) and to report a concealed item instead of its content; `auto` marks a write
 * from automatic sync so the host can rate limit it. Old hosts ignore all of them.
 */
export interface NativeClipboardExtras {
  png?: string;
  sync?: boolean;
  images?: boolean;
  auto?: boolean;
}
/** The one rule for what a request may carry, shared by every layer that forwards it. */
export function isValidNativeClipboardRequest(
  operation: "read" | "write",
  text: unknown,
  extras?: NativeClipboardExtras,
): boolean {
  const png = extras?.png;
  if (operation === "read")
    return (
      text === undefined &&
      png === undefined &&
      extras?.auto === undefined &&
      (extras?.images !== true || extras.sync === true)
    );
  if (extras?.sync !== undefined || extras?.images !== undefined) return false;
  if ((text === undefined) === (png === undefined)) return false;
  return text !== undefined ? isValidNativeClipboardText(text) : isValidNativeClipboardPng(png);
}
export const NativeClipboardResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("read"), text: NativeClipboardTextSchema }),
  z.object({
    status: z.literal("image"),
    format: z.literal("png"),
    base64: NativeClipboardPngSchema,
  }),
  /** Sync reads only: the platform marks this item as hidden from history (for example a password). */
  z.object({ status: z.literal("concealed") }),
  /** Sync reads only: nothing syncable (empty, unsupported kind, or over a limit). */
  z.object({ status: z.literal("empty") }),
  z.object({ status: z.literal("written") }),
  z.object({ status: z.literal("denied"), code: StreamDenialCodeSchema }),
]);
export type NativeClipboardResult = z.infer<typeof NativeClipboardResultSchema>;
export const StreamDesktopClipboardReadRequestSchema = z.object({
  type: z.literal("stream.desktop.clipboard.read.request"),
  requestId: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  authorized: z.literal(true),
  /** COMPAT(nativeClipboardSync): absent means a plain manual text read. */
  sync: z.boolean().optional(),
  images: z.boolean().optional(),
});
export const StreamDesktopClipboardWriteRequestSchema =
  StreamDesktopClipboardReadRequestSchema.omit({ sync: true, images: true }).extend({
    type: z.literal("stream.desktop.clipboard.write.request"),
    text: NativeClipboardTextSchema.optional(),
    png: NativeClipboardPngSchema.optional(),
    auto: z.boolean().optional(),
  });
export const StreamDesktopClipboardReadResponseSchema = z.object({
  type: z.literal("stream.desktop.clipboard.read.response"),
  payload: z.object({ requestId: z.string().min(1).max(200), result: NativeClipboardResultSchema }),
});
export const StreamDesktopClipboardWriteResponseSchema =
  StreamDesktopClipboardReadResponseSchema.extend({
    type: z.literal("stream.desktop.clipboard.write.response"),
  });

/**
 * Agent viewing sessions on this computer (ADR-0158). One pair: list the sessions to show a note for,
 * or let an Owner approve, deny or stop one. Rows carry no image data and no credentials.
 */
const AgentDesktopPointSchema = z.number().int().min(0).max(16384);
const AgentDesktopButtonSchema = z.enum(["left", "middle", "right"]);

/**
 * One thing an agent does on a screen it controls. Points are pixels of the last screenshot that agent
 * took; the host that owns the screen maps them, so a caller never names raw screen coordinates.
 */
export const AgentDesktopActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("click"),
    x: AgentDesktopPointSchema,
    y: AgentDesktopPointSchema,
    button: AgentDesktopButtonSchema.optional(),
    count: z.number().int().min(1).max(3).optional(),
  }),
  z.object({ action: z.literal("move"), x: AgentDesktopPointSchema, y: AgentDesktopPointSchema }),
  z.object({
    action: z.literal("drag"),
    x: AgentDesktopPointSchema,
    y: AgentDesktopPointSchema,
    toX: AgentDesktopPointSchema,
    toY: AgentDesktopPointSchema,
    button: AgentDesktopButtonSchema.optional(),
  }),
  z.object({
    action: z.literal("scroll"),
    x: AgentDesktopPointSchema,
    y: AgentDesktopPointSchema,
    direction: z.enum(["up", "down", "left", "right"]),
    amount: z.number().int().min(1).max(50).optional(),
  }),
  z.object({ action: z.literal("type"), text: z.string().min(1).max(4000) }),
  z.object({ action: z.literal("key"), key: z.string().min(1).max(64) }),
]);
export type AgentDesktopAction = z.infer<typeof AgentDesktopActionSchema>;

/** The host engine's answer to one batch of agent input (ADR-0165). */
export const NativeAgentInputResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("applied") }),
  z.object({
    status: z.literal("unavailable"),
    reason: z.enum(["locked", "no-source", "permission", "busy", "failed", "unsupported"]),
  }),
]);
export type NativeAgentInputResult = z.infer<typeof NativeAgentInputResultSchema>;

export const StreamDesktopAgentSessionSchema = z.object({
  sessionId: z.string().min(1).max(200),
  agentId: z.string().min(1).max(200),
  screenId: z.string().min(1).max(200),
  state: z.enum(["pending", "active"]),
  requestedAtMs: z.number().int().nonnegative(),
  /** COMPAT(agentDesktopControl): true when the session may click and type. Absent means view only. */
  control: z.boolean().optional(),
});
export type StreamDesktopAgentSession = z.infer<typeof StreamDesktopAgentSessionSchema>;

export const StreamDesktopAgentRequestSchema = z.object({
  type: z.literal("stream.desktop.agent.request"),
  requestId: z.string().min(1).max(200),
  /**
   * list / approve / deny / stop: a person on an Owner connection. The `agent-*` actions are an agent on a paired
   * computer acting through that computer's Owner route (cross-host, ADR-0158); that computer has proved the agent.
   */
  action: z.enum([
    "list",
    "approve",
    "deny",
    "stop",
    "agent-screens",
    "agent-request",
    "agent-status",
    "agent-snapshot",
    "agent-end",
    "agent-input",
  ]),
  sessionId: z.string().min(1).max(200).optional(),
  /** `agent-*` only: the calling agent's id on its own computer, and that computer's server id. */
  agentId: z.string().min(1).max(200).optional(),
  peerServerId: z.string().min(1).max(200).optional(),
  screenId: z.string().min(1).max(200).optional(),
  maxWidth: z.number().int().min(64).max(4096).optional(),
  maxHeight: z.number().int().min(64).max(4096).optional(),
  /** `agent-input` only. An older host does not know the action and answers nothing. */
  input: AgentDesktopActionSchema.optional(),
});
export type StreamDesktopAgentRequest = z.infer<typeof StreamDesktopAgentRequestSchema>;

export const StreamDesktopAgentResponseSchema = z.object({
  type: z.literal("stream.desktop.agent.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    sessions: z.array(StreamDesktopAgentSessionSchema).max(50),
    /** Absent for `list`. A refusal carries a stable code, never a message with details. */
    result: z
      .union([
        z.object({
          ok: z.literal(true),
          /** `agent-screens`. */
          screens: z
            .array(z.object({ id: z.string().max(200), name: z.string().max(200) }))
            .max(32)
            .optional(),
          /** `agent-request` and `agent-status`. */
          session: z
            .object({
              sessionId: z.string().min(1).max(200),
              state: z.enum(["pending", "active"]),
              screenId: z.string().max(200).optional(),
              expiresAtMs: z.number().int().nonnegative(),
              control: z.boolean().optional(),
            })
            .optional(),
          /** `agent-snapshot`. */
          image: z
            .object({
              base64: z.string().min(1).max(NATIVE_SNAPSHOT_MAX_BASE64_BYTES),
              width: z.number().int().min(1).max(7680),
              height: z.number().int().min(1).max(4320),
              capturedAtMs: z.number().int().nonnegative(),
              notice: z.string().max(2000),
            })
            .optional(),
        }),
        z.object({
          ok: z.literal(false),
          code: z.string().max(80),
          retryAfterMs: z.number().int().nonnegative().optional(),
          reason: z.string().max(40).optional(),
        }),
      ])
      .optional(),
  }),
});
export type StreamDesktopAgentResponse = z.infer<typeof StreamDesktopAgentResponseSchema>;
