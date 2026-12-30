import type {
  NativeMediaSessions,
  NativeStreamDelivery,
  NativeStreamRoute,
} from "../../app-development/native-app-preview/index.js";
import {
  createNativeStreamDelivery,
  nativeStreamRequest,
} from "../../app-development/native-app-preview/stream-delivery.js";
import { z } from "zod";
import type { PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";
import { PreviewAppIconSchema, type PreviewAppIcon } from "@getpaseo/protocol/preview-app-icon";
import {
  PairingSnapshot,
  IdentityProofSession,
  identityKey,
} from "../../pairing/client-identity/index.js";
import { IdentityProofSchema } from "@getpaseo/protocol/client-identity";
import { connect } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { PreviewAccess, type PreviewLaunchPolicy } from "./access.js";
import { TeamAccess } from "./teams.js";
import { ViewerAppSelection } from "./viewer-app-selection.js";
import { PreviewSessions, type PreviewRuntime, type PreviewTarget } from "./sessions.js";
import { RenderedPreviewSessions, type RenderedPreviewEngine } from "./rendered-sessions.js";
import {
  RenderedPreviewRequestSchema,
  RENDERED_PREVIEW_CHUNK_BYTES,
} from "@getpaseo/protocol/rendered-preview";
import { bridgePreviewService } from "./connect.js";
import { previewDuplex, type PreviewSocket } from "./channel.js";
import { creditPreviewDuplex } from "./credit-channel.js";
import {
  BuildDownloadRequestSchema,
  type BuildDownloadRequest,
} from "@getpaseo/protocol/build-download";
import { isLocalPublishTarget } from "../../store-publishing/local-publish/index.js";
import { isIdePreviewTarget } from "./ide-stream.js";
import {
  PreviewAuthenticationTransactions,
  type PreviewAuthConfigurationSnapshot,
  type PreviewAuthScope,
} from "../preview-authentication/index.js";
import {
  PreviewAuthRequestSchema,
  PreviewAuthFailureCodeSchema,
  type PreviewAuthRequest,
  type PreviewAuthResponse,
  type PreviewAuthCapturedIntent,
} from "@getpaseo/protocol/preview-authentication";
import { readBuildDownload, type BuildDownloadPort } from "./build-downloads.js";
import { PreviewEntitlement } from "./entitlement.js";
import {
  isTimeMeteredViewingRoute,
  isUnmeteredViewingRoute,
  privatePreviewViewingRoute,
  type AttestedViewingRoute,
  type RemoteAccessTime,
  type RemoteTimeReservation,
} from "../../remote-routes/remote-access-time/index.js";
import {
  TierLimitError,
  featureUnavailableError,
} from "../../account-billing/entitlements/tier-limits.js";
import {
  PREVIEW_CREDIT_WINDOW,
  PreviewAccountAssociateSchema,
  PreviewAccountRestoreSchema,
  PreviewDiagnosticsRequestSchema,
  PreviewDenialSchema,
  PreviewTargetSchema,
  type PreviewAccountAssociate,
  type PreviewAccountRestore,
  type PreviewDiagnosticEntry,
} from "@getpaseo/protocol/client-preview";
import {
  NativePreviewBindingSchema,
  NativePreviewViewportSchema,
  NativePreviewOpenSchema,
  NativePreviewOpenAnySchema,
  NativePreviewIdleStatusRequestSchema,
  NATIVE_PREVIEW_CHANNEL_VERSION,
  NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES,
  NATIVE_PREVIEW_FRAME_V3_VERSION,
  NATIVE_PREVIEW_IDLE_V4_VERSION,
  NATIVE_PREVIEW_VIDEO_VERSION,
  NATIVE_PREVIEW_MAX_FRAME_CHUNKS,
  NATIVE_PREVIEW_MAX_FRAME_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
} from "@getpaseo/protocol/native-preview";

const PREVIEW_STARTUP_TIMEOUT_MS = 60_000;
const DIAGNOSTIC_WINDOW_MS = 60_000;
const DIAGNOSTIC_WINDOW_LIMIT = 128;
const NATIVE_MAX_INBOUND_BYTES = 16 * 1024;
const NATIVE_MAX_OUTBOUND_BYTES =
  NATIVE_PREVIEW_MAX_FRAME_BYTES +
  NATIVE_PREVIEW_MAX_FRAME_CHUNKS * NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES +
  NATIVE_MAX_INBOUND_BYTES;
function nativeInboundBytes(raw: unknown): number {
  if (typeof raw === "string") return Buffer.byteLength(raw);
  if (raw instanceof ArrayBuffer) return raw.byteLength;
  if (ArrayBuffer.isView(raw)) return raw.byteLength;
  return Infinity;
}
function nativeOutboundBytes(value: string | Uint8Array | ArrayBuffer): number {
  if (typeof value === "string") return Buffer.byteLength(value);
  return value.byteLength;
}

// Canonical request shapes for the account envelopes, shared with clients through
// the built @getpaseo/protocol package rather than a local mirror.
type AccountAssociateRequest = PreviewAccountAssociate;
type AccountRestoreRequest = PreviewAccountRestore;

// v3 shares the v2 `type` literal, so it sits outside the type-discriminated
// union and is tried first; every other admission keeps its single discriminator.
const Admission = z.union([
  NativePreviewOpenAnySchema,
  z.discriminatedUnion("type", [
    NativePreviewOpenSchema,
    z
      .object({
        type: z.literal("lyre.preview.enroll"),
        code: z.string().max(128),
        identity: IdentityProofSchema,
      })
      .strict(),
    z
      .object({
        type: z.literal("lyre.preview.link"),
        credential: z.string().max(128),
        identity: IdentityProofSchema,
        includePreviewCapabilities: z.literal(true).optional(),
        includeAppIcon: z.literal(true).optional(),
      })
      .strict(),
    PreviewAccountAssociateSchema,
    PreviewAccountRestoreSchema,
    z
      .object({
        type: z.literal("lyre.preview.open"),
        credential: z.string().max(128),
        remote: PreviewTargetSchema.optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("lyre.preview.desktop-access"),
        credential: z.string().min(1).max(128),
      })
      .strict(),
    z
      .object({
        type: z.literal("lyre.preview.connect"),
        credential: z.string().max(128),
        token: z.string().max(128),
        remote: PreviewTargetSchema.optional(),
        flowControl: z.literal("credit-v1").optional(),
        receiveWindow: z.literal(PREVIEW_CREDIT_WINDOW).optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("lyre.preview.status"),
        credential: z.string().max(128),
        token: z.string().max(128),
        remote: PreviewTargetSchema.optional(),
        includeReportContext: z.literal(true).optional(),
        renewLease: z.literal(true).optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("lyre.preview.idle-status"),
        credential: z.string().max(128),
        token: z.string().max(128),
        remote: PreviewTargetSchema.optional(),
      })
      .strict(),
    z
      .object({
        type: z.enum(["lyre.preview.activity", "lyre.preview.keep-running"]),
        credential: z.string().max(128),
        token: z.string().max(128),
        remote: PreviewTargetSchema.optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("lyre.preview.close"),
        credential: z.string().max(128),
        token: z.string().max(128),
        remote: PreviewTargetSchema.optional(),
      })
      .strict(),
    PreviewDiagnosticsRequestSchema,
    ...RenderedPreviewRequestSchema.options,
    ...PreviewAuthRequestSchema.options,
    ...BuildDownloadRequestSchema.options,
  ]),
]);
function isBuildDownload(input: z.infer<typeof Admission>): input is BuildDownloadRequest {
  return input.type === "lyre.preview.build.files" || input.type === "lyre.preview.build.chunk";
}
type RenderedAdmission = Extract<
  z.infer<typeof Admission>,
  {
    type:
      | "lyre.preview.render.open"
      | "lyre.preview.render.frame"
      | "lyre.preview.render.video"
      | "lyre.preview.render.input"
      | "lyre.preview.render.close";
  }
>;
function isRenderedAdmission(input: z.infer<typeof Admission>): input is RenderedAdmission {
  return (
    input.type === "lyre.preview.render.open" ||
    input.type === "lyre.preview.render.frame" ||
    input.type === "lyre.preview.render.video" ||
    input.type === "lyre.preview.render.input" ||
    input.type === "lyre.preview.render.close"
  );
}
function authenticationIntentStatus(
  captured: PreviewAuthCapturedIntent | null,
  config: PreviewAuthConfigurationSnapshot,
  scriptName: string,
  metadata: Partial<PreviewAuthResponse>,
): PreviewAuthResponse {
  const admitted =
    captured &&
    config.configuration.providers.some(
      (p) => p.id === captured.providerId && p.scripts.includes(scriptName),
    );
  if (captured && !admitted) throw new Error("PREVIEW_AUTH_SETUP_REQUIRED");
  return {
    type: "lyre.preview.auth.status",
    state: admitted ? "intent" : "idle",
    ...metadata,
    ...(admitted
      ? { intent: { providerId: captured.providerId, appAttemptId: captured.appAttemptId } }
      : {}),
  };
}
type NativePreviewOpenRequest = z.infer<typeof NativePreviewOpenAnySchema>;
export interface NativePreviewLease {
  /** Record limit the lease's frames use; absent means the v2 60 KiB limit. */
  readonly frameChunkRecordBytes?: number;
  readonly idleDeadlineAt?: number;
  readonly idleV4?: boolean;
  readonly sessionId: string;
  readonly grantId: string;
  readonly projectId: string;
  readonly workspaceId: string;
  readonly targetId: string;
  readonly deviceId: string;
  readonly generation: number;
  readonly grant: "view" | "control";
  readonly viewport: Readonly<ReturnType<typeof NativePreviewViewportSchema.parse>>;
  readonly signal: AbortSignal;
  assertAuthorized(operation: "input" | "frame"): void;
  close(): void;
  /** Whether this target can produce live video. */
  readonly video?: boolean;
}
export interface NativePreviewChannelAdapter {
  /** Absent where no target can encode; null for a lease whose target cannot. */
  startEncodedVideo?(input: {
    lease: NativePreviewLease;
    signal: AbortSignal;
    quality?: { maxBitrate: number; maxFps: number; maxDimension: number };
    deliver(
      unit: import("../../app-development/native-app-preview/android-video-access-units.js").AndroidVideoAccessUnit,
      signal: AbortSignal,
    ): Promise<void>;
  }): Promise<{ stop(): void; done: Promise<void> } | null>;
  open(input: {
    principalId: string;
    target: Readonly<PreviewTarget>;
    targetId: string;
    grant: "view" | "control";
    transport: PreviewTransport;
    signal: AbortSignal;
    /** Negotiated frame flow; the adapter must honor v3 framing when asked. */
    version: 2 | 3 | 4 | 5;
  }): Promise<NativePreviewLease>;
  message(input: {
    lease: NativePreviewLease;
    raw: string | Uint8Array | ArrayBuffer;
  }): Promise<readonly (string | Uint8Array | ArrayBuffer)[] | void>;
  revokePrincipal?(principalId: string): void;
}
type DiagnosticAdmission = Extract<z.infer<typeof Admission>, { type: "lyre.preview.diagnostics" }>;
/** Host-authoritative app-only account admission. Supplied by the composition
 * root; absent means the feature is unconfigured and both account envelopes
 * fail closed. */
export interface AccountAppUserPort {
  stillAuthorized(accountId: string, appId: string): boolean;
  associate(input: {
    accessToken: string;
    signal: AbortSignal;
    deviceGrantId: string;
    target: PreviewTarget;
  }): Promise<{ appId: string }>;
  restore(input: { accessToken: string; signal: AbortSignal }): Promise<{
    accountId: string;
    apps: readonly { appId: string; workspaceId: string; scriptName: string }[];
  }>;
}
export interface PreviewHostDependencies {
  /** Shared account timer, supplied by bootstrap only for hosted remote viewing. */
  remoteAccessTime?: Pick<RemoteAccessTime, "open">;
  authenticationConfiguration?(
    target: PreviewTarget,
  ): Promise<PreviewAuthConfigurationSnapshot | null>;
  appIcon?(target: PreviewTarget): Promise<PreviewAppIcon | null>;
  buildDownloads?: BuildDownloadPort;
  renderedTargetAvailable?(target: PreviewTarget): Promise<boolean> | boolean;
  /** Host-owned first page for a rendered target; replaces any viewer-supplied path. */
  renderedInitialPath?(target: PreviewTarget): string | undefined;
  /** Owner Electron renderer reached only through the authenticated local owner session. */
  renderedEngine?: RenderedPreviewEngine;
  /** RTC signaling admission is independent of the app preview lease. */
  mayBindRenderedVideo?(input: {
    sessionId: string;
    principalId: string;
    target: PreviewTarget;
  }): Promise<boolean>;
  native?: NativePreviewChannelAdapter;
  /** Experimental native media owner; absent/disabled keeps PNG delivery. */
  nativeVideo?: () => NativeMediaSessions | null;
  /**
   * Live app-only account admission for `lyre.preview.associate` and
   * `lyre.preview.restore`. Read lazily so bootstrap can compose it after the
   * host exists.
   */
  accountApps?: () => AccountAppUserPort | null;
  /**
   * Optional first-frame router for another feature's authenticated envelope on
   * this same socket (for example `lyre.stream.*` remote-desktop traffic).
   * Returning true hands the socket off: preview admission stops and the
   * external owner handles every later frame. Identity challenges are answered
   * before this runs, and a thrown error closes the socket fail-closed.
   */
  admitExternal?(socket: PreviewSocket, raw: unknown, transport?: PreviewTransport): boolean;
  /** Effective host viewer policy; this read-only check never opens a desktop. */
  desktopViewerEnabled?: () => boolean;
  /**
   * Trusted optional adapter; no plan/identity is accepted from preview messages.
   * `remote` is false for local IPC and direct LAN preview, which do not consume
   * the remote live-preview client cap.
   */
  reserveClient?(principalId: string, target: PreviewTarget, remote: boolean): () => void;
  /** Notifies the daemon that paid access or tier changed, so gated providers refresh. */
  onEntitlementChanged?: () => void;
  home: string;
  pairings: PairingSnapshot;
  serverId: string;
  /** Principal-scoped so a per-client project resolves to the viewer's own instance. */
  resolve(principalId: string, target: PreviewTarget): PreviewRuntime | null;
  /** Starts the shared service, or the viewer's per-client instance, then resolves. */
  launch(principalId: string, target: PreviewTarget): Promise<unknown>;
  isConfiguredService(target: PreviewTarget): Promise<boolean>;
  /**
   * Fired when a viewer's lease ends. `remaining` is the live lease count for the
   * same principal and target, so the composition root stops a per-client instance
   * only when its last viewer goes away. Shared targets are ignored.
   */
  onLeaseRevoked?(principalId: string, target: PreviewTarget, remaining: number): void;
  onInactivityChanged?(target: PreviewTarget, runtimeId: string): boolean | void;
  idleSettings?(): PreviewIdleSettings;
  /** Accepted input only; status, capture, lease and connection probes never call this. */
  onInteraction?(
    principalId: string,
    target: PreviewTarget,
  ): Promise<number | null | undefined> | number | null | undefined;
  idleDeadline?(principalId: string, target: PreviewTarget): Promise<number | null> | number | null;
  idleState?(
    principalId: string,
    target: PreviewTarget,
  ):
    | Promise<{ idleDeadlineAt?: number; appRunning: boolean; idleStopFailed?: boolean }>
    | { idleDeadlineAt?: number; appRunning: boolean; idleStopFailed?: boolean };
  recordDiagnostic?: (input: {
    target: PreviewTarget;
    deviceKind: "app-viewer" | "remote-developer";
    entry: PreviewDiagnosticEntry;
  }) => void;
  /** Ephemeral target-bound principals admitted exclusively through authenticated OS IPC. */
  studioLocal?: {
    authenticate(
      credential: string,
      target: PreviewTarget,
    ): {
      principalId: string;
      target: Readonly<PreviewTarget>;
    } | null;
    allows(principalId: string, target: PreviewTarget): boolean;
  };
  remote?: {
    authenticate(credential: string, target: PreviewTarget): Promise<string>;
    isActive(principalId: string): boolean;
    /** The Owner's own paired device, never a Developer or Viewer. Absent means no. */
    isOwnerDevice?(principalId: string): boolean;
  };
}

function initialPathFor(
  dependencies: Pick<PreviewHostDependencies, "renderedInitialPath">,
  target: PreviewTarget,
  requested: string | undefined,
): { initialPath?: string } {
  // The IDE folder is chosen by the host; a viewer's path must never reach its engine.
  if (!isIdePreviewTarget(target)) return requested ? { initialPath: requested } : {};
  const path = dependencies.renderedInitialPath?.(target);
  if (!path) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  return { initialPath: path };
}

type PreviewTransport = "relay" | "local" | "direct" | "rtc";
function bypassesRelayCapability(id: string): boolean {
  return (
    id.startsWith("local:") ||
    id.startsWith("direct:") ||
    id.startsWith("rtc:") ||
    id.startsWith("rtc-local:")
  );
}
// These scope tags are minted only after host ingress attestation and credential
// verification. RTC capability eligibility above does not confer a time exemption.
function isUnmeteredPrincipalScope(id: string): boolean {
  return id.startsWith("local:") || id.startsWith("direct:") || id.startsWith("rtc-local:");
}
/**
 * The paired device behind a remote lease on a route the host itself observed to be direct:
 * OS IPC, the encrypted LAN or overlay listener, or an attested local RTC channel. Relayed,
 * unattested and app-only principals return null and keep the ordinary lease.
 */
function directRemoteDevice(id: string): string | null {
  return /^(?:local|direct|rtc-local):remote:(.+)$/.exec(id)?.[1] ?? null;
}
function transportScopes(id: string): string[] {
  return [id, `local:${id}`, `direct:${id}`, `rtc:${id}`, `rtc-local:${id}`];
}
function transportPrincipal(id: string): string {
  if (id.startsWith("local:")) return id.slice(6);
  if (id.startsWith("direct:")) return id.slice(7);
  if (id.startsWith("rtc-local:")) return id.slice(10);
  if (id.startsWith("rtc:")) return id.slice(4);
  return id;
}
function remoteRtcPrincipal(id: string): string {
  const principal = transportPrincipal(id);
  // RTC control owns the authenticated Owner/Developer ID. Private preview
  // adds its remote namespace; app-only principals cannot cross this boundary.
  if (!principal.startsWith("remote:")) throw new Error("PREVIEW_ACCESS_DENIED");
  return principal.slice(7);
}

/** Versions 4 and 5 carry the idle policy. */
function asksIdlePolicy(
  input: NativePreviewOpenRequest,
): input is Extract<
  NativePreviewOpenRequest,
  { version: typeof NATIVE_PREVIEW_IDLE_V4_VERSION | typeof NATIVE_PREVIEW_VIDEO_VERSION }
> {
  return (
    input.version === NATIVE_PREVIEW_IDLE_V4_VERSION ||
    input.version === NATIVE_PREVIEW_VIDEO_VERSION
  );
}

/** The route this viewer's own socket took; the caller cannot name it. */
/** Older viewers keep the framing they were given; only a video viewer asks for more. */
function nativeAdapterVersion(
  version: NativePreviewOpenRequest["version"],
):
  | typeof NATIVE_PREVIEW_CHANNEL_VERSION
  | typeof NATIVE_PREVIEW_FRAME_V3_VERSION
  | typeof NATIVE_PREVIEW_VIDEO_VERSION {
  if (version === NATIVE_PREVIEW_VIDEO_VERSION) return NATIVE_PREVIEW_VIDEO_VERSION;
  return version === NATIVE_PREVIEW_FRAME_V3_VERSION
    ? NATIVE_PREVIEW_FRAME_V3_VERSION
    : NATIVE_PREVIEW_CHANNEL_VERSION;
}

function nativeStreamRoute(transport: PreviewTransport): NativeStreamRoute {
  if (transport === "local") return "local";
  return transport === "direct" ? "lan" : "relay";
}
function previewInactivityRoute(device: { id: string }): "local" | "relay" | "unknown" {
  // Prefixes are assigned by authenticated host ingress, never by the caller.
  let inactivityRoute: "local" | "relay" | "unknown" = "relay";
  if (device.id.startsWith("local:") || device.id.startsWith("direct:")) inactivityRoute = "local";
  else if (device.id.startsWith("rtc:") || device.id.startsWith("rtc-local:"))
    inactivityRoute = "unknown";
  return inactivityRoute;
}

export class PrivatePreviewHost {
  private cloudRuntimeAdmission?: { enter(): () => void };
  setCloudRuntimeAdmission(gate: { enter(): () => void } | undefined): void {
    this.cloudRuntimeAdmission = gate;
  }
  activeSessionCount(): number {
    return (
      Math.max(this.sessions.activeCount(), this.rendered?.activeCount() ?? 0) +
      this.nativeLeases.size +
      this.nativePending.size
    );
  }
  /** Stop leases without disposing the configured host after an unsuccessful VM stop. */
  async stopActiveSessions(): Promise<void> {
    this.sessions.revokeAll();
    for (const pending of this.nativePending.values()) pending.controller.abort();
    for (const lease of this.nativeLeases.values()) lease.close();
    this.nativeLeases.clear();
    for (const socket of this.sockets) socket.close(1001);
    this.sockets.clear();
    await this.rendered?.stopActive();
  }
  private readonly nativeTime = new WeakMap<NativePreviewLease, RemoteTimeReservation>();
  private readonly authentication = new PreviewAuthenticationTransactions();
  readonly entitlement: PreviewEntitlement;
  readonly access: PreviewAccess;
  readonly teams: TeamAccess;
  private readonly sessions: PreviewSessions;
  private readonly rendered?: RenderedPreviewSessions;
  private readonly sockets = new Set<PreviewSocket>();
  private readonly principals = new Map<PreviewSocket, string>();
  private readonly nativeLeases = new Map<PreviewSocket, NativePreviewLease>();
  private readonly nativePending = new Map<
    PreviewSocket,
    {
      controller: AbortController;
      principalId: string;
      target: Readonly<PreviewTarget>;
    }
  >();
  private readonly nativeBusy = new Set<PreviewSocket>();
  private readonly nativeIdlePolicy = new WeakMap<PreviewSocket, number>();
  private readonly nativeVideoBusy = new Set<PreviewSocket>();
  private readonly nativeStreams = new Map<PreviewSocket, NativeStreamDelivery>();
  private readonly nativeVideoQueue = new Map<PreviewSocket, unknown[]>();
  private readonly diagnosticWindows = new Map<string, { startedAt: number; count: number }>();
  private readonly nativeAdapter?: NativePreviewChannelAdapter;
  private closed = false;
  private directAvailable = true;
  /** Trusted host identity is supplied here, never taken from the upgrade request. */
  allowsNativeBrowserLanPresentation(proof: string): boolean {
    return (
      !this.closed &&
      this.directAvailable &&
      this.access.allowsNativeBrowserLan(proof, this.dependencies.serverId)
    );
  }
  constructor(private readonly dependencies: PreviewHostDependencies) {
    const native = dependencies.native;
    this.nativeAdapter = native
      ? {
          open: native.open.bind(native),
          message: native.message.bind(native),
          revokePrincipal: native.revokePrincipal?.bind(native),
          startEncodedVideo: native.startEncodedVideo?.bind(native),
        }
      : undefined;
    this.entitlement = new PreviewEntitlement(
      () => {
        // Paid lease expiry falls back to Free, which is local and LAN only: relayed
        // sessions end here while local/direct ones continue. Device/project revocation and shutdown retain their independent owners.
        if (this.entitlement.limits().relayLivePreview) return;
        this.sessions.revokeWhere((id) => !bypassesRelayCapability(id));
        for (const [socket, id] of this.principals)
          if (!bypassesRelayCapability(id)) socket.close(4003, "PREVIEW_PAID_REQUIRED");
      },
      undefined,
      dependencies.onEntitlementChanged,
    );
    this.viewerApps = new ViewerAppSelection(dependencies.home);
    const revokeDevice = (id: string, sourceChanged = false) => {
      this.diagnosticWindows.delete(id);
      this.diagnosticWindows.delete(`local:${id}`);
      this.diagnosticWindows.delete(`direct:${id}`);
      this.diagnosticWindows.delete(`rtc:${id}`);
      this.diagnosticWindows.delete(`rtc-local:${id}`);
      for (const [socket, principal] of this.principals)
        if (transportScopes(id).includes(principal)) {
          // The relay may normalize WebSocket close codes. Carry the public reason
          // inside the authenticated channel before terminating its application stream.
          void Promise.resolve(
            socket.send(
              JSON.stringify({
                type: sourceChanged ? "lyre.preview.source-changed" : "lyre.preview.revoked",
              }),
            ),
          ).catch(() => socket.close());
          socket.close(
            sourceChanged ? 4001 : 4003,
            sourceChanged ? "PREVIEW_SOURCE_CHANGED" : "PREVIEW_ACCESS_REVOKED",
          );
        }
      try {
        this.nativeAdapter?.revokePrincipal?.(id);
      } catch {
        // Revocation must continue closing host-owned sockets and leases.
      }
      for (const [_socket, pending] of this.nativePending) {
        if (transportScopes(id).includes(pending.principalId)) pending.controller.abort();
      }
      for (const [socket, lease] of this.nativeLeases) {
        if (transportScopes(id).includes(this.principals.get(socket) ?? "")) {
          try {
            lease.close();
          } catch {
            // A faulty adapter cannot prevent remaining sessions from revoking.
          }
        }
      }
      this.sessions.revokePrincipal(id, sourceChanged);
      this.sessions.revokePrincipal(`local:${id}`, sourceChanged);
      this.sessions.revokePrincipal(`direct:${id}`, sourceChanged);
      this.sessions.revokePrincipal(`rtc:${id}`, sourceChanged);
      this.sessions.revokePrincipal(`rtc-local:${id}`, sourceChanged);
    };
    this.retireViewer = (id) => revokeDevice(id, true);
    this.access = new PreviewAccess(
      dependencies.pairings,
      revokeDevice,
      () => this.entitlement.limits(),
      dependencies.accountApps
        ? {
            stillAuthorized: (accountId, appId) =>
              dependencies.accountApps?.()?.stillAuthorized(accountId, appId) ?? false,
          }
        : undefined,
      this.viewerApps,
    );
    this.teams = new TeamAccess(
      dependencies.home,
      dependencies.pairings,
      revokeDevice,
      undefined,
      () => this.entitlement.limits(),
    );
    this.sessions = new PreviewSessions({
      allows: (id, target) => this.allows(id, target),
      resolve: dependencies.resolve,
      onRevoke: dependencies.onLeaseRevoked,
      onChanged: dependencies.onInactivityChanged,
      reserveClient: dependencies.reserveClient
        ? (id, target) =>
            dependencies.reserveClient!(
              transportPrincipal(id),
              target,
              !isUnmeteredPrincipalScope(id),
            )
        : undefined,
      now: Date.now,
      schedule: (fn, duration) => {
        const timer = setTimeout(fn, duration);
        timer.unref();
        return () => clearTimeout(timer);
      },
    });
    if (dependencies.renderedEngine)
      this.rendered = new RenderedPreviewSessions(this.sessions, dependencies.renderedEngine);
  }
  targetChanged(target: PreviewTarget, sourceChanged = false) {
    if (sourceChanged)
      for (const id of this.access.viewerIdsForTarget(target)) this.retireViewer(id);
    this.sessions.revokeTarget(target);
    for (const pending of this.nativePending.values()) {
      if (
        pending.target.workspaceId === target.workspaceId &&
        pending.target.scriptName === target.scriptName
      )
        pending.controller.abort();
    }
  }
  readonly viewerApps: ViewerAppSelection;
  private readonly retireViewer: (id: string) => void;
  selectViewerApp(
    target: PreviewTarget,
    expectedScriptName: string | null,
  ): { changed: boolean; viewers: number } {
    if (this.closed) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    const changed = this.viewerApps.set(target, expectedScriptName);
    const ids = changed ? this.access.viewerIds(target.workspaceId) : [];
    for (const id of ids) this.retireViewer(id);
    return { changed, viewers: ids.length };
  }
  supportsBuildDownloads(): boolean {
    return this.dependencies.buildDownloads !== undefined;
  }
  supportsAuthentication(): boolean {
    return typeof this.dependencies.authenticationConfiguration === "function";
  }
  async buildDownloadAvailable(target: PreviewTarget): Promise<boolean> {
    const downloads = this.dependencies.buildDownloads;
    if (
      !downloads ||
      !isLocalPublishTarget(target) ||
      this.closed ||
      !(await this.dependencies.isConfiguredService(target))
    )
      return false;
    const runtime = downloads.resolvePreviewRuntime(target);
    if (!runtime) return false;
    try {
      const files = await downloads.listDownloadFiles(target, runtime.releaseId);
      const current = downloads.resolvePreviewRuntime(target);
      return (
        !this.closed &&
        current?.port === runtime.port &&
        current?.runtimeId === runtime.runtimeId &&
        current.releaseId === runtime.releaseId &&
        files.length > 0
      );
    } catch {
      return false;
    }
  }
  private async previewCapabilities(credential: string) {
    const device = this.access.authenticate(credential);
    if (
      !isLocalPublishTarget(device.target) ||
      this.closed ||
      !(await this.dependencies.isConfiguredService(device.target))
    )
      return {};
    const rendered = await this.dependencies.renderedTargetAvailable?.(device.target);
    const downloads =
      this.access.allowsBuildDownloads(device.id, device.target) &&
      (await this.buildDownloadAvailable(device.target)) &&
      this.access.allowsBuildDownloads(device.id, device.target);
    if (!this.access.allows(device.id, device.target) || this.closed)
      throw new Error("PREVIEW_ACCESS_DENIED");
    return {
      ...(rendered ? { renderedPreview: true as const } : {}),
      ...(downloads ? { buildDownloads: true as const } : {}),
    };
  }
  private allows(id: string, target: PreviewTarget) {
    if (id.startsWith("direct:") && !this.directAvailable) return false;
    // Free namespaces are assigned only by the IPC/encrypted LAN endpoints after authentication.
    // Relay messages cannot select it or reuse its tokens.
    if (bypassesRelayCapability(id)) id = transportPrincipal(id);
    // Check the host's live capability independently of device/project authority.
    // Local IPC and direct LAN transports never reach this branch.
    else if (!this.entitlement.limits().relayLivePreview) return false;
    // The embedded IDE exposes the host's editor and terminals. Only an authenticated
    // Owner/Developer remote session may lease it; no app-only grant can name it.
    if (isIdePreviewTarget(target) && !id.startsWith("remote:")) return false;
    if (id.startsWith("studio-local:"))
      return this.dependencies.studioLocal?.allows(id, target) === true;
    return id.startsWith("remote:")
      ? this.dependencies.remote?.isActive(id.slice(7)) === true
      : this.access.allows(id, target);
  }
  private async authenticateRemote(credential: string, target: PreviewTarget) {
    if (!this.dependencies.remote) throw new Error("PREVIEW_ACCESS_DENIED");
    const principalId = await this.dependencies.remote.authenticate(credential, target);
    return { id: `remote:${principalId}`, target, launchPolicy: "start-or-attach" as const };
  }
  revokeStudioLocalPrincipal(principalId: string): void {
    if (!principalId.startsWith("studio-local:")) return;
    const id = `local:${principalId}`;
    this.diagnosticWindows.delete(id);
    this.sessions.revokePrincipal(id);
    for (const [socket, principal] of this.principals)
      if (principal === id) socket.close(4003, "PREVIEW_ACCESS_REVOKED");
  }
  revokeRemotePrincipal(principalId: string) {
    const transportIds = new Set(transportScopes(`remote:${principalId}`));
    for (const id of transportIds) {
      this.diagnosticWindows.delete(id);
      this.sessions.revokePrincipal(id);
    }
    for (const pending of this.nativePending.values())
      if (transportIds.has(pending.principalId)) pending.controller.abort();
    for (const [socket, principal] of this.principals)
      if (transportIds.has(principal)) socket.close(4003, "PREVIEW_ACCESS_REVOKED");
  }
  /** Credentials are interpreted only in their explicitly selected authority domain. */
  attach(socket: PreviewSocket, initialFrame?: unknown) {
    this.attachTransport(socket, initialFrame, "relay");
  }
  /** Composition must admit this entry only from an actual local IPC socket. */
  attachLocal(socket: PreviewSocket) {
    this.attachTransport(socket, undefined, "local");
  }
  /** A revoked or re-scoped device loses its long direct leases and their streams at once. */
  revokeDirectOwnerSessions(principalId: string) {
    this.sessions.revokeDirectOwners((id) => directRemoteDevice(id) === principalId);
  }
  /** The app behind this target started, stopped or was replaced. */
  runtimeChanged(target: PreviewTarget) {
    this.sessions.revalidateDirectOwners(target);
  }
  private directOwnerCheck(principalId: string): (() => boolean) | undefined {
    const device = directRemoteDevice(principalId);
    if (device === null) return undefined;
    return () => this.dependencies.remote?.isOwnerDevice?.(device) === true;
  }
  /** Listener shutdown/network withdrawal retires direct grants' live leases only. */
  revokeDirectSessions() {
    this.directAvailable = false;
    for (const pending of this.nativePending.values())
      if (pending.principalId.startsWith("direct:")) pending.controller.abort();
    this.sessions.revokeWhere((id) => id.startsWith("direct:"));
    for (const [socket, id] of this.principals)
      if (id.startsWith("direct:")) socket.close(4003, "PREVIEW_DISCONNECTED");
  }
  /**
   * A freshly (re)created encrypted LAN listener re-enables direct preview
   * admission. Without this the host instance stays latched unavailable after
   * any network change and every later direct attempt fails closed.
   */
  enableDirectSessions() {
    this.directAvailable = true;
  }
  /** Only the host-owned encrypted LAN listener may select this transport. */
  attachDirect(socket: PreviewSocket) {
    if (!this.directAvailable) {
      socket.close(4003, "PREVIEW_DISCONNECTED");
      return;
    }
    this.attachTransport(socket, undefined, "direct");
  }
  /** Only the host's OS-IPC RTC binding route may call this with a server-verified owner. */
  attachRtcBound(
    socket: PreviewSocket,
    binding: {
      principalId: string;
      target: PreviewTarget;
      transport?: "relay";
      attestedRoute?: AttestedViewingRoute;
    },
  ) {
    this.attachTransport(
      socket,
      undefined,
      binding.transport === "relay" ? "relay" : "rtc",
      binding,
    );
  }
  private attachTransport(
    socket: PreviewSocket,
    initialFrame: unknown,
    transport: PreviewTransport,
    binding?: { principalId: string; target: PreviewTarget; attestedRoute?: AttestedViewingRoute },
  ) {
    if (this.closed || this.sockets.size >= 256) {
      socket.close(4003, "PREVIEW_ACCESS_UNAVAILABLE");
      return;
    }
    this.sockets.add(socket);
    const identity = new IdentityProofSession(this.dependencies.serverId);
    let admitted = false;
    let timer = setTimeout(() => socket.close(4003, "PAIR_REQUIRED"), 5000);
    let frameIdleTimer: ReturnType<typeof setTimeout> | undefined;
    let persistentFrame: string | null = null;
    let frameInFlight = false;
    let frameQueued = false;
    timer.unref();
    socket.on("close", () => {
      clearTimeout(timer);
      clearTimeout(frameIdleTimer);
      this.sockets.delete(socket);
      this.principals.delete(socket);
      const lease = this.nativeLeases.get(socket);
      this.nativeLeases.delete(socket);
      this.nativePending.get(socket)?.controller.abort();
      this.nativePending.delete(socket);
      this.nativeBusy.delete(socket);
      this.nativeStreams.get(socket)?.close();
      this.nativeStreams.delete(socket);
      this.nativeVideoBusy.delete(socket);
      this.nativeVideoQueue.delete(socket);
      try {
        lease?.close();
      } catch {
        // Socket teardown must not be interrupted by adapter cleanup failures.
      }
    });
    socket.on("error", () => socket.close(4003, "PREVIEW_CONNECTION_FAILED"));
    const runFrame = (raw: string) => {
      clearTimeout(frameIdleTimer);
      frameInFlight = true;
      void this.admit(socket, raw, transport, identity, binding)
        .then(() => {
          if (!this.sockets.has(socket)) return undefined;
          frameIdleTimer = setTimeout(() => socket.close(1000), 30000);
          frameIdleTimer.unref();
          return undefined;
        })
        .catch((error: unknown) => this.deny(socket, this.denialCode(error)))
        .finally(() => {
          frameInFlight = false;
          if (frameQueued && this.sockets.has(socket)) {
            frameQueued = false;
            runFrame(raw);
          }
        });
    };
    const admit = (raw: unknown) => {
      if (admitted) {
        if (!persistentFrame) return;
        // A stream is pinned to the original serialized credential, lease,
        // target and render ID. Each request still repeats host admission.
        if (raw !== persistentFrame || frameQueued) {
          socket.close(4003, "PREVIEW_ACCESS_DENIED");
          return;
        }
        if (frameInFlight) frameQueued = true;
        else runFrame(persistentFrame);
        return;
      }
      try {
        if (typeof raw === "string" && Buffer.byteLength(raw) <= 2048) {
          const parsed = JSON.parse(raw);
          if (parsed?.type === "lyre.identity.challenge") {
            const challenge = identity.issue(parsed, "preview");
            clearTimeout(timer);
            timer = setTimeout(() => socket.close(4003, "PAIRING_IDENTITY_DENIED"), 5000);
            timer.unref();
            void Promise.resolve(socket.send(JSON.stringify(challenge))).catch(() =>
              socket.close(4003, "PAIRING_IDENTITY_DENIED"),
            );
            return;
          }
        }
      } catch {
        socket.close(4003, "PAIRING_IDENTITY_DENIED");
        return;
      }
      let external = false;
      try {
        // A bound RTC data channel is project preview only. The shared relay
        // door also understands viewer/stream admissions, which must never be
        // reachable through this engine-only IPC binding.
        external = !binding && this.dependencies.admitExternal?.(socket, raw, transport) === true;
      } catch {
        admitted = true;
        clearTimeout(timer);
        socket.close(4003, "PREVIEW_ACCESS_DENIED");
        return;
      }
      admitted = true;
      clearTimeout(timer);
      if (external) return;
      if (typeof raw === "string") {
        try {
          const parsed = RenderedPreviewRequestSchema.safeParse(JSON.parse(raw));
          if (
            parsed.success &&
            parsed.data.type === "lyre.preview.render.frame" &&
            parsed.data.persistent === true
          ) {
            persistentFrame = raw;
            runFrame(raw);
            return;
          }
        } catch {
          // The normal admission parser reports the existing typed denial.
        }
      }
      void this.admit(socket, raw, transport, identity, binding).catch((error: unknown) =>
        this.deny(socket, this.denialCode(error)),
      );
    };
    socket.on("message", admit);
    if (initialFrame !== undefined) admit(initialFrame);
  }
  /**
   * Map an admission failure to a denial code an older client already understands.
   * A typed tier refusal carries its own wire code; adding a new enum value would
   * break clients that validate the denial enum.
   */
  private denialCode(error: unknown): string {
    if (error instanceof Error && error.message === "PREVIEW_SOURCE_CHANGED") return error.message;
    if (error instanceof TierLimitError) return error.wireCode;
    if (
      error instanceof Error &&
      (error.message === "PREVIEW_PAID_REQUIRED" ||
        /^PAIRING_(IDENTITY_DENIED|IDENTITY_REQUIRED|STORAGE_REPAIR_REQUIRED|LIMIT_REACHED|REAPPROVAL_REQUIRED)$/.test(
          error.message,
        ))
    )
      return error.message;
    return "PREVIEW_ACCESS_DENIED";
  }
  private async deny(socket: PreviewSocket, code: string = "PREVIEW_ACCESS_DENIED") {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.resolve().then(() =>
          socket.send(
            code === "PREVIEW_SOURCE_CHANGED"
              ? JSON.stringify({ type: "lyre.preview.source-changed" })
              : JSON.stringify(
                  PreviewDenialSchema.parse({
                    type: "lyre.preview.denied",
                    code,
                  }),
                ),
          ),
        ),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 1000);
          timer.unref();
        }),
      ]);
    } catch {
      // Admission remains denied if its public reason cannot be delivered.
    } finally {
      clearTimeout(timer);
      socket.close(4003, code);
    }
  }
  /** The relay send callback is not a delivery acknowledgement. The client closes
   * after parsing a control response; bound abandoned responses without racing delivery. */
  private waitForResponseReceipt(socket: PreviewSocket) {
    if (!this.sockets.has(socket)) return;
    const deadline = setTimeout(() => socket.close(1000), 30000);
    deadline.unref();
    socket.on("close", () => clearTimeout(deadline));
  }
  private async authenticateTransport(
    input: { credential: string; remote?: PreviewTarget },
    transport: PreviewTransport,
    binding?: { principalId: string; target: PreviewTarget; attestedRoute?: AttestedViewingRoute },
  ) {
    if (transport === "local" && input.remote && !binding) {
      const local = this.dependencies.studioLocal?.authenticate(input.credential, input.remote);
      if (local)
        return {
          id: `local:${local.principalId}`,
          target: local.target,
          launchPolicy: "start-or-attach" as const,
          attestedRoute: "local-ipc" as const,
        };
    }
    const authenticated = input.remote
      ? await this.authenticateRemote(input.credential, input.remote)
      : this.access.authenticate(input.credential);
    if (
      binding &&
      (authenticated.id !== `remote:${binding.principalId}` ||
        authenticated.target.workspaceId !== binding.target.workspaceId ||
        authenticated.target.scriptName !== binding.target.scriptName)
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    const attestedRoute =
      transport === "rtc"
        ? (binding?.attestedRoute ?? "unknown")
        : privatePreviewViewingRoute(transport);
    // Free is local and LAN only. A relayed channel, or an RTC channel whose physical
    // route is not local IPC, loopback or LAN, needs a paid plan. The wire refusal is
    // unchanged (PREVIEW_PAID_REQUIRED) so older clients keep their parsing.
    if (
      (transport === "relay" || (transport === "rtc" && !isUnmeteredViewingRoute(attestedRoute))) &&
      !this.entitlement.limits().relayLivePreview
    )
      throw featureUnavailableError(this.entitlement.tier(), "relayLivePreview");
    // A local RTC lease cannot be borrowed by the same owner on a remote channel.
    const scope =
      transport === "rtc" && isUnmeteredViewingRoute(attestedRoute) ? "rtc-local" : transport;
    return {
      ...authenticated,
      id: transport === "relay" ? authenticated.id : `${scope}:${authenticated.id}`,
      attestedRoute,
    };
  }
  inactivityRoute(target: PreviewTarget, runtimeId: string) {
    return this.sessions.inactivityRoute(target, runtimeId);
  }

  private async admit(
    socket: PreviewSocket,
    raw: unknown,
    transport: PreviewTransport,
    identity: IdentityProofSession,
    binding?: { principalId: string; target: PreviewTarget; attestedRoute?: AttestedViewingRoute },
  ) {
    const release = this.cloudRuntimeAdmission?.enter();
    try {
      return await this.admitCurrent(socket, raw, transport, identity, binding);
    } finally {
      release?.();
    }
  }

  private async admitCurrent(
    socket: PreviewSocket,
    raw: unknown,
    transport: PreviewTransport,
    identity: IdentityProofSession,
    binding?: { principalId: string; target: PreviewTarget },
  ) {
    if (typeof raw !== "string" || Buffer.byteLength(raw) > 8192) throw new Error("PAIR_REQUIRED");
    const input = Admission.parse(JSON.parse(raw));
    if (binding && (!("remote" in input) || !input.remote || input.type === "lyre.native.open"))
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (input.type === "lyre.preview.enroll") return this.enrollPreview(socket, input, identity);
    if (input.type === "lyre.preview.link") return this.linkPreview(socket, input, identity);
    if (input.type === "lyre.preview.associate")
      return this.associateAccountApp(socket, input, identity);
    if (input.type === "lyre.preview.restore")
      return this.restoreAccountApp(socket, input, identity);
    if (input.type === "lyre.preview.desktop-access") {
      return this.sendDesktopAccess(socket, input.credential);
    }
    // Authenticate first, then gate only preview traffic. Chat/enrollment use separate owners.
    const device = await this.authenticateTransport(input, transport, binding);
    const nativeScope = "nativeScope" in device ? device.nativeScope : undefined;
    if (input.type !== "lyre.native.open" && nativeScope) throw new Error("PREVIEW_ACCESS_DENIED");
    if (input.type === "lyre.native.open") {
      this.authorizeNativeAdmission(device, input, nativeScope);
      return this.openNative(socket, device, input, transport);
    }
    if (input.type === "lyre.preview.open") return this.openPreview(socket, device);
    if (isBuildDownload(input)) return this.sendBuildDownload(socket, device, input);
    return this.admitServiceTraffic(socket, device, input);
  }

  private async sendDesktopAccess(socket: PreviewSocket, credential: string) {
    this.access.authenticate(credential);
    await socket.send(
      JSON.stringify({
        type: "lyre.preview.desktop-access",
        enabled: false,
      }),
    );
    this.waitForResponseReceipt(socket);
  }

  private authorizeNativeAdmission(
    device: { id: string; target: PreviewTarget },
    input: NativePreviewOpenRequest,
    nativeScope?: { projectId: string },
  ): void {
    if (
      !input.remote &&
      (!nativeScope ||
        !this.access.allowsNative(
          transportPrincipal(device.id),
          device.target,
          nativeScope.projectId,
          input.targetId,
          input.grant,
        ))
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
  }

  private async enrollPreview(
    socket: PreviewSocket,
    input: Extract<z.infer<typeof Admission>, { type: "lyre.preview.enroll" }>,
    identity: IdentityProofSession,
  ) {
    const verified = identity.consume("preview.enroll", input.code, input.identity);
    if (this.teams.hasInvitation(input.code)) {
      const redeemed = this.teams.redeemAll(input.code, verified);
      const devices = await Promise.all(
        redeemed.devices.map(async (device) => ({
          ...device,
          ...(this.dependencies.idleSettings ? { previewIdleSettings: true } : {}),
          ...(await this.previewCapabilities(device.credential)),
        })),
      );
      if (this.closed || !this.sockets.has(socket)) throw new Error("PREVIEW_ACCESS_DENIED");
      await socket.send(JSON.stringify({ ...redeemed, devices }));
    } else {
      this.teams.assertNotHostBanned(identityKey(verified, "preview.enroll", input.code));
      const enrolled = this.access.enroll(input.code, verified);
      const capabilities = await this.previewCapabilities(enrolled.credential);
      if (this.closed || !this.sockets.has(socket)) throw new Error("PREVIEW_ACCESS_DENIED");
      await socket.send(
        JSON.stringify({
          ...enrolled,
          ...capabilities,
          ...(this.dependencies.idleSettings ? { previewIdleSettings: true } : {}),
        }),
      );
    }
    this.waitForResponseReceipt(socket);
  }

  private async linkPreview(
    socket: PreviewSocket,
    input: Extract<z.infer<typeof Admission>, { type: "lyre.preview.link" }>,
    identity: IdentityProofSession,
  ) {
    const linked = this.access.link(
      input.credential,
      identity.consume("preview.link", input.credential, input.identity),
    );
    const capabilities = input.includePreviewCapabilities
      ? await this.previewCapabilities(input.credential)
      : {};
    const icon = input.includeAppIcon
      ? { appIcon: await this.sharedAppIcon(input.credential) }
      : {};
    if (this.closed || !this.sockets.has(socket)) throw new Error("PREVIEW_ACCESS_DENIED");
    await socket.send(JSON.stringify({ ...linked, ...capabilities, ...icon }));
    this.waitForResponseReceipt(socket);
  }

  private async sharedAppIcon(credential: string): Promise<PreviewAppIcon | null> {
    const device = this.access.authenticate(credential);
    const target = { ...device.target };
    if (!(await this.dependencies.isConfiguredService(target)))
      throw new Error("PREVIEW_ACCESS_DENIED");
    const icon = (await this.dependencies.appIcon?.(target)) ?? null;
    if (this.closed || !this.access.allows(device.id, target))
      throw new Error("PREVIEW_ACCESS_DENIED");
    return icon === null ? null : PreviewAppIconSchema.parse(icon);
  }

  /**
   * Associate the authenticated original preview grant with a verified account
   * session. The client supplies no account, app, grant or role: the credential
   * selects the device, the fixed-service verifier supplies the account and the
   * host resolves the stable app id from its own target mapping.
   */
  private async associateAccountApp(
    socket: PreviewSocket,
    input: AccountAssociateRequest,
    identity: IdentityProofSession,
  ) {
    const accountApps = this.dependencies.accountApps?.() ?? null;
    if (!accountApps) throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
    const device = this.access.authenticate(input.credential);
    // A host-issued app-only grant cannot create the association that justifies it.
    if ("accountRestored" in device) throw new Error("PREVIEW_ACCESS_DENIED");
    identity.consume("preview.link", input.credential, input.identity);
    const controller = new AbortController();
    socket.on("close", () => controller.abort());
    const { appId } = await accountApps.associate({
      accessToken: input.accessToken,
      signal: controller.signal,
      deviceGrantId: device.id,
      target: this.access.originalTarget(device.id),
    });
    await socket.send(JSON.stringify({ type: "lyre.preview.associated", appId }));
    this.waitForResponseReceipt(socket);
  }

  /**
   * Hand a verified app-user session the host-authorized grants for exactly the
   * apps its live original grants resolve to. No invitation is created or
   * consumed and nothing is persisted: the grants live in PreviewAccess memory
   * and are rechecked against the live account decision on every use.
   */
  private async restoreAccountApp(
    socket: PreviewSocket,
    input: AccountRestoreRequest,
    identity: IdentityProofSession,
  ) {
    const accountApps = this.dependencies.accountApps?.() ?? null;
    if (!accountApps) throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
    const verified = identity.consume("preview.enroll", input.accessToken, input.identity);
    const controller = new AbortController();
    socket.on("close", () => controller.abort());
    const restored = await accountApps.restore({
      accessToken: input.accessToken,
      signal: controller.signal,
    });
    const grants = this.access.grantAccountGrants({
      accountId: restored.accountId,
      publicKey: verified.publicKey,
      apps: restored.apps,
    });
    await socket.send(
      JSON.stringify({
        type: "lyre.preview.restored",
        grants: grants.map((grant) => ({
          appId: grant.appId,
          target: { workspaceId: grant.workspaceId, scriptName: grant.scriptName },
          credential: grant.credential,
        })),
      }),
    );
    this.waitForResponseReceipt(socket);
  }

  private async admitServiceTraffic(
    socket: PreviewSocket,
    device: { id: string; target: PreviewTarget },
    input: Exclude<
      z.infer<typeof Admission>,
      {
        type:
          | "lyre.native.open"
          | "lyre.preview.open"
          | "lyre.preview.enroll"
          | "lyre.preview.link"
          | "lyre.preview.associate"
          | "lyre.preview.restore";
      }
    >,
  ) {
    if (
      !(await this.dependencies.isConfiguredService(device.target)) ||
      this.closed ||
      !this.allows(device.id, device.target)
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    this.principals.set(socket, device.id);
    if ("token" in input)
      this.sessions.resolve({ principalId: device.id, token: input.token, target: device.target });
    if (input.type === "lyre.preview.diagnostics") {
      return this.acceptDiagnostics(socket, device.id, device.target, input);
    }
    if (input.type.startsWith("lyre.preview.auth.")) {
      return this.admitAuthenticationTraffic(socket, device, input as PreviewAuthRequest);
    }
    if (isRenderedAdmission(input)) {
      return this.admitRenderedTraffic(socket, device, input);
    }
    if (input.type === "lyre.preview.status") return this.sendPreviewStatus(socket, device, input);
    if (input.type === "lyre.preview.idle-status") {
      this.sessions.resolve({ principalId: device.id, token: input.token, target: device.target });
      return this.sendIdleStatus(socket, device);
    }
    if (input.type === "lyre.preview.activity" || input.type === "lyre.preview.keep-running") {
      this.sessions.resolve({ principalId: device.id, token: input.token, target: device.target });
      const deadlineAt = await this.dependencies.onInteraction?.(device.id, device.target);
      if (deadlineAt === null || !this.dependencies.onInteraction)
        throw new Error("PREVIEW_ACCESS_DENIED");
      await socket.send(
        JSON.stringify({
          active: true,
          ...(typeof deadlineAt === "number" ? { idleDeadlineAt: deadlineAt } : {}),
        }),
      );
      this.waitForResponseReceipt(socket);
      return;
    }
    if (input.type === "lyre.preview.close") {
      this.sessions.resolve({ principalId: device.id, token: input.token, target: device.target });
      this.sessions.revoke(input.token);
      await socket.send(JSON.stringify({ closed: true }));
      this.waitForResponseReceipt(socket);
      return;
    }
    if (input.type === "lyre.preview.connect") {
      return this.connectServiceTraffic(socket, device, input);
    }
  }

  private async sendPreviewStatus(
    socket: PreviewSocket,
    device: { id: string; target: PreviewTarget },
    input: Extract<z.infer<typeof Admission>, { type: "lyre.preview.status" }>,
  ): Promise<void> {
    const scope = { principalId: device.id, token: input.token, target: device.target };
    this.sessions.resolve(scope);
    const renewal =
      input.renewLease && this.dependencies.idleSettings
        ? {
            expiresAt: this.sessions.renew(scope),
            idleSettings: this.dependencies.idleSettings(),
          }
        : {};
    // Report context remains opt-in, independently of renewable lease metadata.
    const reportContext = input.includeReportContext
      ? this.sessions.reportContext(scope)
      : undefined;
    await socket.send(
      JSON.stringify({ active: true, ...renewal, ...(reportContext ? { reportContext } : {}) }),
    );
    this.waitForResponseReceipt(socket);
    return;
  }

  private async admitAuthenticationTraffic(
    socket: PreviewSocket,
    device: { id: string; target: PreviewTarget },
    input: PreviewAuthRequest,
  ) {
    const scope: PreviewAuthScope = {
      principalId: device.id,
      token: input.token,
      target: device.target,
      ...(input.renderId ? { renderId: input.renderId } : {}),
    };
    const live = () => {
      const lease = this.sessions.resolve(scope);
      if (input.renderId) this.rendered?.assert({ ...scope, renderId: input.renderId });
      if (input.renderId && !this.rendered) throw new Error("PREVIEW_ACCESS_DENIED");
      return lease;
    };
    const respond = async (response: PreviewAuthResponse) => {
      live();
      await socket.send(JSON.stringify(response));
      this.waitForResponseReceipt(socket);
    };
    const lease = live();
    if (!this.dependencies.authenticationConfiguration)
      return respond({ type: "lyre.preview.auth.status", state: "unavailable" });
    try {
      const config = await this.dependencies.authenticationConfiguration(device.target);
      live();
      const metadata =
        input.type === "lyre.preview.auth.status" && input.includePreviewAuthentication
          ? { previewAuthentication: true as const }
          : {};
      if (!config) {
        this.authentication.invalidateScope(scope);
        return respond({ type: "lyre.preview.auth.status", state: "unavailable", ...metadata });
      }
      const captured = input.renderId
        ? await this.rendered!.authenticationIntent({ ...scope, renderId: input.renderId })
        : null;
      live();
      if (input.renderId) this.authentication.reconcileDocument(scope, captured?.documentId);
      if (
        input.renderId &&
        (await this.dependencies.authenticationConfiguration(device.target))?.fingerprint !==
          config.fingerprint
      )
        throw new Error("PREVIEW_AUTH_CHANGED");
      live();
      if (input.type === "lyre.preview.auth.status" && !input.attemptId) {
        return respond(
          authenticationIntentStatus(captured, config, device.target.scriptName, metadata),
        );
      }
      if (input.type === "lyre.preview.auth.begin") {
        return respond(this.beginAuthentication(input, scope, lease.signal, config, captured));
      }
      const recordScope = {
        scope,
        lease: lease.signal,
        attemptId: input.attemptId!,
        fingerprint: config.fingerprint,
      };
      if (input.type === "lyre.preview.auth.status")
        return respond(this.authentication.status(recordScope));
      const response = await this.authentication.finish({
        ...recordScope,
        outcome: input.type === "lyre.preview.auth.complete" ? "returned" : "cancelled",
        deliver: input.renderId
          ? async (signal, delivery) => {
              delivery.assertCurrent();
              live();
              const current = await this.dependencies.authenticationConfiguration!(device.target);
              delivery.assertCurrent();
              if (current?.fingerprint !== config.fingerprint)
                throw new Error("PREVIEW_AUTH_CHANGED");
              live();
              await this.rendered!.completeAuthentication(
                { ...scope, renderId: input.renderId! },
                signal,
                delivery.signal,
              );
              live();
            }
          : undefined,
      });
      return respond(response);
    } catch (error) {
      return respond(this.authenticationFailure(error, scope));
    }
  }
  private authenticationFailure(error: unknown, scope: PreviewAuthScope): PreviewAuthResponse {
    const code = PreviewAuthFailureCodeSchema.safeParse(
      error instanceof Error ? error.message : "",
    );
    if (
      code.success &&
      (code.data === "PREVIEW_AUTH_SETUP_REQUIRED" || code.data === "PREVIEW_AUTH_CHANGED")
    )
      this.authentication.invalidateScope(scope);
    if (code.success) return { type: "lyre.preview.auth.status", state: "failed", code: code.data };
    if (error instanceof Error && error.message === "PREVIEW_ACCESS_UNAVAILABLE")
      return { type: "lyre.preview.auth.status", state: "unavailable" };
    throw error;
  }

  private beginAuthentication(
    input: Extract<PreviewAuthRequest, { type: "lyre.preview.auth.begin" }>,
    scope: PreviewAuthScope,
    lease: AbortSignal,
    configuration: PreviewAuthConfigurationSnapshot,
    captured: PreviewAuthCapturedIntent | null,
  ): PreviewAuthResponse {
    if (
      input.renderId &&
      (!captured ||
        captured.providerId !== input.intent.providerId ||
        captured.appAttemptId !== input.intent.appAttemptId)
    )
      throw new Error("PREVIEW_AUTH_CHANGED");
    return this.authentication.begin({
      scope,
      lease,
      intent: input.intent,
      configuration,
      ...(input.renderId
        ? { viewer: this.rendered!.authenticationLifetime({ ...scope, renderId: input.renderId }) }
        : {}),
      ...(captured ? { documentId: captured.documentId } : {}),
    });
  }
  private async connectServiceTraffic(
    socket: PreviewSocket,
    device: { id: string; target: PreviewTarget },
    input: Extract<z.infer<typeof Admission>, { type: "lyre.preview.connect" }>,
  ) {
    if (Boolean(input.flowControl) !== Boolean(input.receiveWindow))
      throw new Error("PREVIEW_CREDIT_DENIED");
    // Deny before a duplex owns socket teardown; bridge revalidation still protects dispatch.
    this.sessions.resolve({ principalId: device.id, token: input.token, target: device.target });
    const credit = input.flowControl ? creditPreviewDuplex(socket) : null;
    const channel = credit?.channel ?? previewDuplex(socket);
    bridgePreviewService({
      sessions: this.sessions,
      principalId: device.id,
      token: input.token,
      target: device.target,
      channel,
      onServiceWrite: credit?.acknowledgeWritten,
      onClose: () => socket.close(),
    });
    await socket.send(
      JSON.stringify({
        ready: true,
        ...(credit ? { flowControl: "credit-v1", receiveWindow: PREVIEW_CREDIT_WINDOW } : {}),
      }),
    );
  }

  private async sendIdleStatus(
    socket: PreviewSocket,
    device: { id: string; target: PreviewTarget },
  ) {
    const idle = await this.dependencies.idleState?.(device.id, device.target);
    const idleDeadlineAt = idle
      ? idle.idleDeadlineAt
      : await this.dependencies.idleDeadline?.(device.id, device.target);
    await socket.send(
      JSON.stringify({
        active: true,
        ...(idleDeadlineAt ? { idleDeadlineAt } : {}),
        ...(idle ? { appRunning: idle.appRunning } : {}),
        ...(idle?.idleStopFailed ? { idleStopFailed: true } : {}),
      }),
    );
    this.waitForResponseReceipt(socket);
  }

  private async admitRenderedTraffic(
    socket: PreviewSocket,
    device: { id: string; target: PreviewTarget },
    input: Extract<
      z.infer<typeof Admission>,
      {
        type:
          | "lyre.preview.render.open"
          | "lyre.preview.render.frame"
          | "lyre.preview.render.video"
          | "lyre.preview.render.input"
          | "lyre.preview.render.close";
      }
    >,
  ) {
    if (!this.rendered) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    const scope = { principalId: device.id, token: input.token, target: device.target };
    if (input.type === "lyre.preview.render.open") {
      const opened = await this.rendered.open({
        ...scope,
        width: input.width,
        height: input.height,
        ...initialPathFor(this.dependencies, device.target, input.initialPath),
      });
      try {
        await socket.send(
          JSON.stringify({
            type: "lyre.preview.render.opened",
            ...opened,
            width: input.width,
            height: input.height,
          }),
        );
      } catch (error) {
        await this.rendered.close(opened.renderId);
        throw error;
      }
    } else if (input.type === "lyre.preview.render.frame") {
      const bytes = await this.rendered.frame({ ...scope, renderId: input.renderId });
      const chunkCount = Math.ceil(bytes.length / RENDERED_PREVIEW_CHUNK_BYTES);
      await socket.send(
        JSON.stringify({
          type: "lyre.preview.render.frame",
          renderId: input.renderId,
          codec: "jpeg",
          byteLength: bytes.length,
          chunkCount,
        }),
      );
      for (let offset = 0; offset < bytes.length; offset += RENDERED_PREVIEW_CHUNK_BYTES) {
        this.rendered.assert({ ...scope, renderId: input.renderId });
        await socket.send(bytes.subarray(offset, offset + RENDERED_PREVIEW_CHUNK_BYTES));
      }
    } else if (input.type === "lyre.preview.render.video") {
      this.rendered.assert({ ...scope, renderId: input.renderId });
      if (
        !this.dependencies.mayBindRenderedVideo ||
        !(await this.dependencies.mayBindRenderedVideo({
          sessionId: input.sessionId,
          principalId: remoteRtcPrincipal(device.id),
          target: device.target,
        }))
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      this.rendered.assert({ ...scope, renderId: input.renderId });
      await this.rendered.video({
        ...scope,
        renderId: input.renderId,
        sessionId: input.sessionId,
      });
      await socket.send(
        JSON.stringify({ type: "lyre.preview.render.video.ack", renderId: input.renderId }),
      );
    } else if (input.type === "lyre.preview.render.input") {
      await this.rendered.input({ ...scope, renderId: input.renderId, event: input.event });
      await socket.send(
        JSON.stringify({ type: "lyre.preview.render.input.ack", renderId: input.renderId }),
      );
    } else {
      await this.rendered.closeOwned({ ...scope, renderId: input.renderId });
      await socket.send(
        JSON.stringify({ type: "lyre.preview.render.closed", renderId: input.renderId }),
      );
    }
    if (input.type !== "lyre.preview.render.frame" || input.persistent !== true)
      this.waitForResponseReceipt(socket);
  }

  private async sendBuildDownload(
    socket: PreviewSocket,
    device: { id: string; target: PreviewTarget },
    input: BuildDownloadRequest,
  ) {
    const downloads = this.dependencies.buildDownloads;
    if (!downloads) throw new Error("PREVIEW_ACCESS_DENIED");
    this.principals.set(socket, device.id);
    const scope = { principalId: device.id, token: input.token, target: device.target };
    const requireGrant = () => {
      if (
        this.closed ||
        !this.sockets.has(socket) ||
        !this.access.allowsBuildDownloads(transportPrincipal(device.id), device.target)
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      return this.sessions.resolve(scope);
    };
    const assertAuthorized = async () => {
      requireGrant();
      if (!(await this.dependencies.isConfiguredService(device.target)))
        throw new Error("PREVIEW_ACCESS_DENIED");
      requireGrant();
    };
    const lease = requireGrant();
    const onAbort = () => socket.close(4003, "PREVIEW_ACCESS_DENIED");
    lease.signal.addEventListener("abort", onAbort, { once: true });
    socket.on("close", () => lease.signal.removeEventListener("abort", onAbort));
    try {
      const result = await readBuildDownload({
        port: downloads,
        target: device.target,
        request: input,
        assertAuthorized,
      });
      await assertAuthorized();
      await socket.send(JSON.stringify(result));
      this.waitForResponseReceipt(socket);
    } finally {
      lease.signal.removeEventListener("abort", onAbort);
    }
  }

  private async reserveNativeTime(
    socket: PreviewSocket,
    controller: AbortController,
    attestedRoute: AttestedViewingRoute,
    close: () => void,
  ): Promise<RemoteTimeReservation | undefined> {
    if (!isTimeMeteredViewingRoute(attestedRoute) || !this.dependencies.remoteAccessTime) return;
    const time = await this.dependencies.remoteAccessTime.open(controller.signal, () => {
      try {
        socket.close(4003, "PREVIEW_PAID_REQUIRED");
      } finally {
        controller.abort();
        close();
      }
    });
    socket.on("close", () => {
      time.release();
      controller.abort();
    });
    return time;
  }

  private bindNativeTime(lease: NativePreviewLease, time?: RemoteTimeReservation): void {
    if (!time) return;
    this.nativeTime.set(lease, time);
    lease.signal.addEventListener("abort", time.release, { once: true });
    if (!time.allowed()) throw new Error("PREVIEW_PAID_REQUIRED");
  }

  private async openNative(
    socket: PreviewSocket,
    device: {
      id: string;
      target: PreviewTarget;
      launchPolicy: PreviewLaunchPolicy;
      attestedRoute?: AttestedViewingRoute;
    },
    input: NativePreviewOpenRequest,
    transport: PreviewTransport,
  ) {
    const adapter = this.nativeAdapter;
    if (
      !adapter ||
      !this.sockets.has(socket) ||
      input.target.workspaceId !== device.target.workspaceId ||
      input.target.scriptName !== device.target.scriptName
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (this.closed || !this.allows(device.id, device.target))
      throw new Error("PREVIEW_ACCESS_DENIED");
    const hostLease = new AbortController();
    this.nativePending.set(socket, {
      controller: hostLease,
      principalId: device.id,
      target: Object.freeze({ ...device.target }),
    });
    let lease: NativePreviewLease | undefined;
    let remoteTime: RemoteTimeReservation | undefined;
    try {
      remoteTime = await this.reserveNativeTime(
        socket,
        hostLease,
        device.attestedRoute ?? "unknown",
        () => lease?.close(),
      );
      lease = await adapter.open({
        principalId: device.id,
        target: Object.freeze({ ...device.target }),
        targetId: input.targetId,
        grant: input.grant,
        transport,
        signal: hostLease.signal,
        version: nativeAdapterVersion(input.version),
      });
      this.bindNativeTime(lease, remoteTime);
      await this.validateNativeLease(hostLease, socket, device, input, lease);
      this.principals.set(socket, device.id);
      this.nativeLeases.set(socket, lease);
      if (
        asksIdlePolicy(input) &&
        input.includeIdleSettings &&
        lease.idleV4 &&
        this.dependencies.idleSettings
      )
        this.nativeIdlePolicy.set(socket, -1);
      lease.signal.addEventListener("abort", () => socket.close(4003, "PREVIEW_ACCESS_DENIED"), {
        once: true,
      });
      this.attachNativeStream(socket, input.version, lease, adapter, device, transport);
      socket.on("message", (raw) => this.handleNativeMessage(socket, lease!, adapter, device, raw));
      if (hostLease.signal.aborted || !this.sockets.has(socket) || lease.signal.aborted)
        throw new Error("PREVIEW_ACCESS_DENIED");
      lease.assertAuthorized("frame");
      if (!this.allowsNativeLease(device, lease)) throw new Error("PREVIEW_ACCESS_DENIED");
      await socket.send(JSON.stringify(this.nativeOpenedResponse(input, lease)));
    } catch (error) {
      remoteTime?.release();
      hostLease.abort();
      this.nativePending.delete(socket);
      try {
        lease?.close();
      } catch {
        // Cleanup errors do not turn a denied admission into a successful one.
      }
      throw error;
    }
  }
  private nativeOpenedResponse(input: NativePreviewOpenRequest, lease: NativePreviewLease) {
    // Echo v3 only when the adapter actually framed the lease for it, so the
    // client's chunk limits always match what arrives.
    const asksIdle = asksIdlePolicy(input);
    const frameV3 =
      (input.version === NATIVE_PREVIEW_FRAME_V3_VERSION || asksIdle) &&
      lease.frameChunkRecordBytes === NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES;
    const idleV4 = asksIdle && lease.idleV4 === true;
    let version: number = NATIVE_PREVIEW_CHANNEL_VERSION;
    if (idleV4) version = input.version;
    else if (frameV3) version = NATIVE_PREVIEW_FRAME_V3_VERSION;
    return {
      type: "lyre.native.opened",
      version,
      ...(frameV3 ? { frameChunkRecordBytes: NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES } : {}),
      ...(idleV4 && lease.idleDeadlineAt ? { idleDeadlineAt: lease.idleDeadlineAt } : {}),
      ...(version === NATIVE_PREVIEW_VIDEO_VERSION
        ? { video: Boolean(lease.video && this.nativeAdapter?.startEncodedVideo) }
        : {}),
      ...(idleV4 &&
      "includeIdleSettings" in input &&
      input.includeIdleSettings &&
      this.dependencies.idleSettings
        ? { idleSettings: this.dependencies.idleSettings() }
        : {}),
      viewport: lease.viewport,
      binding: {
        projectId: lease.projectId,
        workspaceId: lease.workspaceId,
        targetId: lease.targetId,
        deviceId: lease.deviceId,
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: lease.generation,
        grant: lease.grant,
      },
    };
  }
  private async validateNativeLease(
    hostLease: AbortController,
    socket: PreviewSocket,
    device: { id: string; target: PreviewTarget },
    input: NativePreviewOpenRequest,
    lease: NativePreviewLease,
  ): Promise<void> {
    const valid =
      !hostLease.signal.aborted &&
      !this.closed &&
      this.sockets.has(socket) &&
      this.allowsNativeLease(device, lease) &&
      lease.deviceId === transportPrincipal(device.id) &&
      lease.workspaceId === device.target.workspaceId &&
      lease.targetId === input.targetId &&
      lease.grant === input.grant &&
      Number.isSafeInteger(lease.generation) &&
      lease.generation >= 1 &&
      Boolean(lease.projectId) &&
      Boolean(lease.sessionId) &&
      Boolean(lease.grantId) &&
      NativePreviewBindingSchema.safeParse({
        projectId: lease.projectId,
        workspaceId: lease.workspaceId,
        targetId: lease.targetId,
        deviceId: lease.deviceId,
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: lease.generation,
        grant: lease.grant,
      }).success;
    if (!valid || !NativePreviewViewportSchema.safeParse(lease.viewport).success)
      throw new Error("PREVIEW_ACCESS_DENIED");
  }
  private allowsNativeLease(
    device: { id: string; target: PreviewTarget },
    lease: NativePreviewLease,
  ): boolean {
    if (this.nativeTime.get(lease)?.allowed() === false) return false;
    if (!this.allows(device.id, device.target)) return false;
    if (transportPrincipal(device.id).startsWith("remote:")) return true;
    return this.access.allowsNative(
      transportPrincipal(device.id),
      device.target,
      lease.projectId,
      lease.targetId,
      lease.grant,
    );
  }
  private attachNativeStream(
    socket: PreviewSocket,
    version: NativePreviewOpenRequest["version"],
    lease: NativePreviewLease,
    adapter: NativePreviewChannelAdapter,
    device: { id: string; target: PreviewTarget },
    transport: PreviewTransport,
  ): void {
    if (version !== NATIVE_PREVIEW_VIDEO_VERSION || !lease.video) return;
    const route = nativeStreamRoute(transport);
    this.nativeStreams.set(socket, this.createNativeStream(socket, lease, adapter, device, route));
  }

  /** True when the message controlled this socket's video stream and needs no reply. */
  private takeStreamMessage(socket: PreviewSocket, parsed: unknown): boolean {
    const stream = this.nativeStreams.get(socket);
    if (!stream) return false;
    // Stream control never waits behind a capture and has no response of its own.
    const request = nativeStreamRequest(parsed);
    if (request) {
      try {
        stream.request(request);
      } catch {
        socket.close(4003, "PREVIEW_ACCESS_DENIED");
      }
      return true;
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      "type" in parsed &&
      parsed.type === "lyre.native.input"
    )
      stream.interacted();
    return false;
  }

  private createNativeStream(
    socket: PreviewSocket,
    lease: NativePreviewLease,
    adapter: NativePreviewChannelAdapter,
    device: { id: string; target: PreviewTarget },
    route: NativeStreamRoute,
  ): NativeStreamDelivery {
    return createNativeStreamDelivery({
      binding: {
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: lease.generation,
      },
      route,
      start: async (input) => (await adapter.startEncodedVideo?.({ lease, ...input })) ?? null,
      // The same live checks a screenshot passes, before every record.
      authorized: () => {
        if (
          this.nativeLeases.get(socket) !== lease ||
          !this.sockets.has(socket) ||
          lease.signal.aborted ||
          !this.allowsNativeLease(device, lease)
        )
          return false;
        try {
          lease.assertAuthorized("frame");
          return true;
        } catch {
          return false;
        }
      },
      send: (data) => socket.send(data),
      denied: () => socket.close(4003, "PREVIEW_ACCESS_DENIED"),
    });
  }

  private handleNativeMessage(
    socket: PreviewSocket,
    lease: NativePreviewLease,
    adapter: NativePreviewChannelAdapter,
    device: { id: string; target: PreviewTarget },
    raw: unknown,
  ): void {
    if (this.nativeLeases.get(socket) !== lease) {
      socket.close(4003, "PREVIEW_ACCESS_DENIED");
      return;
    }
    if (nativeInboundBytes(raw) > NATIVE_MAX_INBOUND_BYTES) {
      socket.close(4003, "PREVIEW_ACCESS_DENIED");
      return;
    }
    try {
      if (!this.allowsNativeLease(device, lease) || lease.signal.aborted)
        throw new Error("PREVIEW_ACCESS_DENIED");
      lease.assertAuthorized("frame");
    } catch {
      socket.close(4003, "PREVIEW_ACCESS_DENIED");
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(
        typeof raw === "string" ? raw : Buffer.from(raw as Uint8Array).toString("utf8"),
      );
    } catch {
      parsed = null;
    }
    if (this.takeStreamMessage(socket, parsed)) return;
    const videoRequest =
      typeof parsed === "object" &&
      parsed !== null &&
      "type" in parsed &&
      typeof parsed.type === "string" &&
      parsed.type.startsWith("lyre.native.video.");
    const busy = videoRequest ? this.nativeVideoBusy : this.nativeBusy;
    if (busy.has(socket)) {
      if (videoRequest) {
        // A slow media admission must not disconnect the separate PNG/input
        // channel. In particular, an eventual close needs to run after open.
        const queued = this.nativeVideoQueue.get(socket) ?? [];
        if (queued.length < 4) {
          queued.push(raw);
          this.nativeVideoQueue.set(socket, queued);
          return;
        }
      }
      socket.close(4003, "PREVIEW_ACCESS_DENIED");
      return;
    }
    busy.add(socket);
    void Promise.resolve()
      .then(async () => {
        if (
          parsed &&
          typeof parsed === "object" &&
          "type" in parsed &&
          parsed.type === "lyre.native.idle-status"
        ) {
          const policyRequest = NativePreviewIdleStatusRequestSchema.parse(parsed);
          const previous = this.nativeIdlePolicy.get(socket);
          if (
            previous === undefined ||
            !this.dependencies.idleSettings ||
            policyRequest.sessionId !== lease.sessionId ||
            policyRequest.grantId !== lease.grantId ||
            policyRequest.generation !== lease.generation ||
            policyRequest.sequence <= previous
          )
            throw new Error("PREVIEW_ACCESS_DENIED");
          lease.assertAuthorized("frame");
          if (
            !this.allowsNativeLease(device, lease) ||
            lease.signal.aborted ||
            this.nativeLeases.get(socket) !== lease
          )
            throw new Error("PREVIEW_ACCESS_DENIED");
          this.nativeIdlePolicy.set(socket, policyRequest.sequence);
          return [
            JSON.stringify({
              ...policyRequest,
              idleSettings: this.dependencies.idleSettings(),
              ...(lease.idleDeadlineAt ? { idleDeadlineAt: lease.idleDeadlineAt } : {}),
            }),
          ];
        }
        const media = this.dependencies.nativeVideo?.();
        if (videoRequest && media) {
          const responses = await media.request(
            {
              principalId: device.id,
              accountingPrincipalId: transportPrincipal(device.id),
              socket,
              lease,
              authorized: () =>
                this.nativeLeases.get(socket) === lease &&
                this.sockets.has(socket) &&
                this.allowsNativeLease(device, lease),
            },
            parsed,
          );
          if (responses) return responses;
        }
        const responses = await adapter.message({
          lease,
          raw: raw as string | Uint8Array | ArrayBuffer,
        });
        return responses;
      })
      .then(async (responses) => {
        if (!responses || this.nativeLeases.get(socket) !== lease || lease.signal.aborted) return;
        if (!Array.isArray(responses) || responses.length > NATIVE_PREVIEW_MAX_FRAME_CHUNKS + 1)
          throw new Error("PREVIEW_ACCESS_DENIED");
        let total = 0;
        for (const response of responses) {
          lease.assertAuthorized("frame");
          if (!this.allowsNativeLease(device, lease)) throw new Error("PREVIEW_ACCESS_DENIED");
          const size = nativeOutboundBytes(response);
          total += size;
          const recordLimit =
            typeof response === "string"
              ? NATIVE_MAX_INBOUND_BYTES
              : (lease.frameChunkRecordBytes ?? NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES);
          if (size > recordLimit || total > NATIVE_MAX_OUTBOUND_BYTES)
            throw new Error("PREVIEW_ACCESS_DENIED");
          if (this.nativeLeases.get(socket) !== lease || lease.signal.aborted) return;
          await socket.send(response);
        }
        return undefined;
      })
      .catch(() => {
        socket.close(4003, "PREVIEW_ACCESS_DENIED");
      })
      .finally(() => {
        busy.delete(socket);
        if (!videoRequest) return;
        const queued = this.nativeVideoQueue.get(socket);
        const next = queued?.shift();
        if (!queued?.length) this.nativeVideoQueue.delete(socket);
        if (next !== undefined && this.nativeLeases.get(socket) === lease && !lease.signal.aborted)
          this.handleNativeMessage(socket, lease, adapter, device, next);
      });
  }
  private async reservePreviewTime(
    device: { id: string; target: PreviewTarget; attestedRoute?: AttestedViewingRoute },
    token: string,
  ): Promise<void> {
    if (!isTimeMeteredViewingRoute(device.attestedRoute) || !this.dependencies.remoteAccessTime)
      return;
    const scope = { principalId: device.id, token, target: device.target };
    const live = this.sessions.resolve(scope);
    const time = await this.dependencies.remoteAccessTime.open(
      live.signal,
      () => this.sessions.revoke(token, true),
      () => this.sessions.viewingActive(token),
    );
    if (!time.allowed()) throw new Error("PREVIEW_PAID_REQUIRED");
    this.sessions.restrict(token, time.allowed);
    this.sessions.resolve(scope);
  }

  private async openPreview(
    socket: PreviewSocket,
    device: {
      id: string;
      target: PreviewTarget;
      launchPolicy: PreviewLaunchPolicy;
      attestedRoute?: AttestedViewingRoute;
    },
  ) {
    // Capture before asynchronous admission checks: an attach-only grant cannot
    // start a service or silently switch to a replacement runtime during admission.
    const attachOnly = device.launchPolicy === "attach-only";
    const currentRuntime = attachOnly ? this.dependencies.resolve(device.id, device.target) : null;
    const admittedRuntime = currentRuntime ? { ...currentRuntime } : null;
    if (attachOnly && !admittedRuntime) throw new Error("PREVIEW_ACCESS_DENIED");
    const configured = await this.dependencies.isConfiguredService(device.target);
    this.assertCurrentViewerTarget(device);
    if (!configured || this.closed || !this.allows(device.id, device.target))
      throw new Error("PREVIEW_ACCESS_DENIED");
    this.principals.set(socket, device.id);
    if (!attachOnly) {
      try {
        await this.ensureService(device);
      } finally {
        this.assertCurrentViewerTarget(device);
      }
    }
    const stillConfigured = await this.dependencies.isConfiguredService(device.target);
    this.assertCurrentViewerTarget(device);
    if (!stillConfigured) throw new Error("PREVIEW_ACCESS_DENIED");
    if (attachOnly) {
      const runtime = this.dependencies.resolve(device.id, device.target);
      if (
        !runtime ||
        runtime.runtimeId !== admittedRuntime?.runtimeId ||
        runtime.port !== admittedRuntime.port
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
    }
    const inactivityRoute = previewInactivityRoute(device);
    const directOwner = this.directOwnerCheck(device.id);
    const lease = this.sessions.issue({
      principalId: device.id,
      target: device.target,
      inactivityRoute,
      ...(directOwner ? { directOwner } : {}),
    });
    try {
      await this.reservePreviewTime(device, lease.token);
      await socket.send(
        JSON.stringify({
          ...lease,
          ...(this.dependencies.idleSettings
            ? { renewable: true, idleSettings: this.dependencies.idleSettings() }
            : {}),
        }),
      );
    } catch (error) {
      this.sessions.revoke(lease.token);
      throw error;
    }
    this.waitForResponseReceipt(socket);
  }
  private assertCurrentViewerTarget(device: { id: string; target: PreviewTarget }) {
    if (transportPrincipal(device.id).startsWith("remote:")) return;
    const selected = this.viewerApps.get(device.target.workspaceId);
    if (
      selected &&
      selected.scriptName !== device.target.scriptName &&
      this.allows(device.id, selected)
    )
      throw new Error("PREVIEW_SOURCE_CHANGED");
  }
  private async acceptDiagnostics(
    socket: PreviewSocket,
    principalId: string,
    target: PreviewTarget,
    input: DiagnosticAdmission,
  ): Promise<void> {
    const now = Date.now();
    const prior = this.diagnosticWindows.get(principalId);
    const window =
      prior && now - prior.startedAt < DIAGNOSTIC_WINDOW_MS ? prior : { startedAt: now, count: 0 };
    if (window.count + input.entries.length > DIAGNOSTIC_WINDOW_LIMIT)
      throw new Error("PREVIEW_DIAGNOSTIC_LIMIT");
    window.count += input.entries.length;
    this.diagnosticWindows.set(principalId, window);
    for (const entry of input.entries)
      this.dependencies.recordDiagnostic?.({
        target,
        deviceKind: input.remote ? "remote-developer" : "app-viewer",
        entry,
      });
    await socket.send(JSON.stringify({ accepted: input.entries.length }));
    this.waitForResponseReceipt(socket);
  }
  private async ensureService(device: { id: string; target: PreviewTarget }) {
    // A viewer lease has its own lifecycle; reopening must reuse the existing service.
    if (!this.dependencies.resolve(device.id, device.target)) {
      try {
        await this.dependencies.launch(device.id, device.target);
      } catch (error) {
        // Another authorized launch may have won the existing runtime owner's lock.
        if (!this.dependencies.resolve(device.id, device.target)) throw error;
      }
    }
    const deadline = Date.now() + PREVIEW_STARTUP_TIMEOUT_MS;
    let ready = false;
    while (Date.now() < deadline && !this.closed && this.allows(device.id, device.target)) {
      const runtime = this.dependencies.resolve(device.id, device.target);
      if (runtime)
        ready = await new Promise<boolean>((resolve) => {
          const socket = connect({ host: "127.0.0.1", port: runtime.port });
          const finish = (value: boolean) => {
            socket.destroy();
            resolve(value);
          };
          socket.setTimeout(500, () => finish(false));
          socket.once("connect", () => finish(true));
          socket.once("error", () => finish(false));
        });
      if (ready) break;
      await delay(100);
    }
    if (!ready) throw new Error("PREVIEW_LAUNCH_FAILED");
  }
  close() {
    this.closed = true;
    this.entitlement.close();
    this.sessions.close();
    this.authentication.close();
    void this.rendered?.closeAll();
    for (const socket of this.sockets) socket.close(1001);
    this.sockets.clear();
    this.diagnosticWindows.clear();
  }
}
