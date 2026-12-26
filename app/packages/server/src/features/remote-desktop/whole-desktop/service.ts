import { randomUUID } from "node:crypto";
import type { AgentRemoteDesktopService } from "../agent-remote-desktop/index.js";
import {
  DIRECT_INPUT_LEASE_MS,
  normalizeStreamText,
  StreamBitrateKbpsSchema,
  StreamBitrateResultSchema,
  type StreamBitrateResult,
} from "@getpaseo/protocol/remote-desktop";
import type {
  DesktopGatewayConfig,
  StreamDesktopAvailability,
  StreamDesktopGrant,
  StreamDesktopOpenResult,
  DesktopInstructions,
  StreamDesktopScreen,
  StreamVirtualDisplayCapability,
  StreamVirtualDisplaySelection,
  StreamVirtualDisplayCreateResult,
  StreamVirtualDisplayRemoveResult,
} from "@getpaseo/protocol/whole-desktop";
import {
  type NativeClipboardExtras,
  type NativeClipboardResult,
} from "@getpaseo/protocol/whole-desktop";
import {
  clipboardRequestRejection,
  clipboardResultAllowed,
  needsClipboardSync,
} from "./clipboard-policy.js";
import { DesktopInstructionsSchema } from "@getpaseo/protocol/whole-desktop";
import type {
  StreamDesktopPrivacyCurtainAction,
  StreamDesktopPrivacyCurtainResult,
} from "@getpaseo/protocol/whole-desktop";
import type {
  StreamDenialCode,
  StreamHostCapabilities,
  StreamVideoPreference,
  StreamIceServer,
  StreamInputEvent,
  StreamSignal,
  StreamSessionDescriptor,
} from "@getpaseo/protocol/remote-desktop";
import type { DesktopConfigStore } from "./store.js";
import { allowsDesktopInstruction } from "./input.js";
import { probeDesktopTarget } from "./probe.js";
import type { RemoteAccessTime } from "../../remote-routes/remote-access-time/index.js";
import { resolveHostDistribution } from "../../host-presence/host-distribution/index.js";

export interface DesktopCaller {
  /** Derived from the physical host ingress, never the request payload. */
  remote?: boolean;
  /** Physical transport source, not a reusable principal or client-supplied id. */
  source: object;
  kind: "owner" | "viewer";
  allowed(): boolean;
  /** Independent live control consent, required in addition to viewing access. */
  controlAllowed?(): boolean;
  /**
   * Whether this device holds the separate control grant right now. Losing it ends a control
   * session; a view session is not affected. Absent means no per-device control grant applies.
   */
  controlPermitted?(): boolean;
  /** Native host screen policy. Saved external gateways keep their existing admission. */
  nativeAllowed?(): boolean;
  nativeInputAllowed?(): boolean;
  /**
   * Whether this connection may send a native input message right now. Input that
   * skips the daemon is only admitted while this stays true; absent refuses it.
   */
  inputPermitted?(): boolean;
  /** Explicit live owner permission; pairing/desktop access alone never grants clipboard. */
  nativeClipboardAllowed?(): boolean;
  signal: AbortSignal;
  data(sessionId: string, instructions: DesktopInstructions): void;
  signalNative?(sessionId: string, signal: StreamSignal): void;
  ended(sessionId: string, code: StreamDenialCode): void;
}
interface LiveSession {
  clipboard?: { stream: string; bytes: number };
  id: string;
  token: string;
  caller: DesktopCaller;
  grant: StreamDesktopGrant;
  abort: AbortController;
  native?: { session: StreamSessionDescriptor; unbind: () => void };
  screenId?: string;
  attached: boolean;
  nativeClipboard?: boolean;
  clipboardBusy?: boolean;
  /** Start times of recent automatic-sync operations, for the per-session rate limit. */
  autoClipboardTimes?: number[];
  pending: string[][];
  pendingBytes: number;
  unacknowledged: number;
  /** Absent only between construction and the caller's first watcher start. */
  timer?: ReturnType<typeof setInterval>;
  /** Present only while this session's input goes straight to the host. */
  directInput?: ReturnType<typeof setInterval>;
  detach(): void;
}

function curtainDenied(
  code: StreamDenialCode,
  reason?: "unsupported" | "disabled" | "unavailable" | "unknown",
): StreamDesktopPrivacyCurtainResult {
  return { status: "denied", code, ...(reason ? { reason } : {}) };
}

function allowsNative(caller: DesktopCaller): boolean {
  return caller.nativeAllowed?.() !== false;
}

interface NativeOpenInput {
  grant: StreamDesktopGrant;
  systemAudio?: boolean;
  directInput?: boolean;
  videoPreference?: StreamVideoPreference;
  screenId?: string;
  maxWidth?: number;
  maxHeight?: number;
  maxBitrateKbps?: number;
  maxFrameRate?: number;
}

function nativeOpenRequest(
  input: NativeOpenInput,
  screenId: string,
  relayIce: StreamIceServer[],
  allowLockedDesktopControl?: () => boolean,
  capabilities?: StreamHostCapabilities,
  callerKind?: DesktopCaller["kind"],
) {
  return {
    deviceId: randomUUID(),
    paired: true as const,
    screenId,
    systemAudio: input.systemAudio === true,
    ...(input.videoPreference && capabilities?.videoPreferences?.includes(input.videoPreference)
      ? { videoPreference: input.videoPreference }
      : {}),
    grant: input.grant === "desktop-control" ? ("control" as const) : ("view" as const),
    ...(input.directInput === true && input.grant === "desktop-control"
      ? { directInput: true }
      : {}),
    ...(input.maxWidth !== undefined ? { maxWidth: input.maxWidth } : {}),
    ...(input.maxHeight !== undefined ? { maxHeight: input.maxHeight } : {}),
    ...(input.maxBitrateKbps !== undefined ? { maxBitrateKbps: input.maxBitrateKbps } : {}),
    ...(input.maxFrameRate !== undefined ? { maxFrameRate: input.maxFrameRate } : {}),
    ...(relayIce.length ? { iceServers: relayIce } : {}),
    ...(allowLockedDesktopControl?.() === true ? { allowLockedDesktop: true } : {}),
    // Derived from the authenticated caller, never the open payload.
    ...(callerKind === "owner" ? { allowSecureDesktop: true } : {}),
  };
}

function nativeHostState(
  engineRegistered: boolean | undefined,
  screenCount: number,
): StreamDesktopAvailability["nativeHostState"] {
  if (engineRegistered === undefined) return undefined;
  if (!engineRegistered) return "disconnected";
  return screenCount > 0 ? "registered" : "no-screens";
}

/** How often the daemon renews a direct input confirmation, well inside its lifetime. */
const DIRECT_INPUT_RENEW_MS = 250;
/** The host lifts a cover this daemon stops renewing; renewal stays well inside that lease. */
const PRIVACY_CURTAIN_RENEW_MS = 5_000;

/**
 * Native desktop control and the saved-gateway slot belong to the Owner. The former single
 * Developer slot is retired with the Developer role (ADR-0146); a Viewer is always denied.
 */
export class WholeDesktopService {
  private readonly sessions = new Map<string, LiveSession>();
  /** Agent viewing sessions (ADR-0158). Attached by the host at start; absent means the feature is off. */
  agentDesktop: AgentRemoteDesktopService | null = null;
  /** The one session whose person asked to hide this computer's screen, if any. */
  private curtainHolder: string | null = null;
  private curtainRenewal: ReturnType<typeof setInterval> | undefined;
  private virtualOpening = false;
  private virtualRemoving = false;
  private virtualLease: {
    source: object;
    screenId: string;
    signal: AbortSignal;
    onAbort: () => void;
    onEnd?: () => void;
  } | null = null;
  constructor(
    private readonly dependencies: {
      remoteAccessTime?: Pick<RemoteAccessTime, "open">;
      /** Live verified host entitlement; absence never grants paid creation. */
      virtualDisplayAllowed?: () => boolean;
      store: DesktopConfigStore;
      probeTarget?: typeof probeDesktopTarget;
      native?: {
        updateBitrate?(id: string, maxBitrateKbps: number | null): Promise<StreamBitrateResult>;
        clipboard?(
          id: string,
          operation: "read" | "write",
          text?: string,
          extras?: NativeClipboardExtras,
        ): Promise<NativeClipboardResult>;
        getCapabilities?(): StreamHostCapabilities;
        /** COMPAT(privacyCurtain): the engine can hide this computer's screen (macOS only). */
        privacyCurtainAvailable?(): boolean;
        privacyCurtain?(
          action: StreamDesktopPrivacyCurtainAction,
        ): Promise<StreamDesktopPrivacyCurtainResult>;
        /** Best effort lift with no answer awaited; the engine's own lease backs it up. */
        releasePrivacyCurtain?(): void;
        hasEngine?(): boolean;
        listDesktopScreens(): StreamDesktopScreen[];
        virtualDisplayCapability?():
          | import("@getpaseo/protocol/whole-desktop").StreamVirtualDisplayCapability
          | undefined;
        createVirtualDisplay?(
          mode: StreamVirtualDisplaySelection,
        ): Promise<StreamVirtualDisplayCreateResult>;
        removeVirtualDisplay?(screenId: string): Promise<StreamVirtualDisplayRemoveResult>;
        openDesktopSession(input: {
          deviceId: string;
          paired: true;
          screenId: string;
          grant: "view" | "control";
          systemAudio?: boolean;
          directInput?: boolean;
          videoPreference?: StreamVideoPreference;
          allowLockedDesktop?: boolean;
          allowSecureDesktop?: boolean;
          maxWidth?: number;
          maxHeight?: number;
          maxBitrateKbps?: number;
          maxFrameRate?: number;
          iceServers?: StreamIceServer[];
        }):
          | { status: "opened"; session: StreamSessionDescriptor }
          | { status: "denied"; code: StreamDenialCode };
        bindViewer(id: string, sink: (signal: StreamSignal) => void): () => void;
        signalSession(id: string, signal: StreamSignal): boolean;
        sendInput(
          id: string,
          event: StreamInputEvent,
          allowLockedDesktop?: boolean,
        ): { status: "accepted" | "denied"; code?: StreamDenialCode };
        grantDirectInput?(id: string, ttlMs: number, allowLockedDesktop?: boolean): void;
        getSession(id: string): StreamSessionDescriptor | null;
        closeSession(id: string): void;
      };
      nativeIceServers?: () => Promise<StreamIceServer[]>;
      /** Host-local macOS consent, read again for every input event. */
      allowLockedDesktopControl?: () => boolean;
      /** The person's Hide this computer's screen setting; absence or false means off. */
      privacyCurtainEnabled?: () => boolean;
    },
  ) {}

  get activeSessions() {
    return this.sessions.size;
  }

  /** Recheck the admitted grant synchronously after a host permission edit. */
  reconcileAccess(): void {
    for (const session of this.sessions.values()) {
      if (!session.caller.allowed() || this.controlRevoked(session))
        this.retire(session.id, "STREAM_REVOKED");
    }
    this.confirmDirectInputSessions();
  }

  /** Retire native capture as soon as the local host reports a disallowed lock. */
  reconcileNativeAccess(): void {
    for (const session of this.sessions.values()) {
      if (session.native && !allowsNative(session.caller))
        this.retire(session.id, "STREAM_REVOKED");
    }
    this.confirmDirectInputSessions();
  }

  /** A control session ends when the device's control grant is taken away; viewing continues. */
  private controlRevoked(session: LiveSession): boolean {
    return session.grant === "desktop-control" && session.caller.controlPermitted?.() === false;
  }

  /** A policy or lock change reaches direct input at once, not at the next renewal. */
  private confirmDirectInputSessions(): void {
    for (const session of this.sessions.values()) this.confirmDirectInput(session);
  }

  /**
   * Applies the checks of one relayed input event ahead of time, and tells the
   * host how long that answer holds. The host applies nothing without it.
   */
  private confirmDirectInput(session: LiveSession): void {
    if (session.directInput === undefined || !session.attached) return;
    const gate = this.nativeInputGate(session);
    if (gate === "revoked") {
      this.retire(session.id, "STREAM_REVOKED");
      return;
    }
    const allowed = gate === "allowed" && session.caller.inputPermitted?.() === true;
    this.dependencies.native?.grantDirectInput?.(
      session.id,
      allowed ? DIRECT_INPUT_LEASE_MS : 0,
      this.dependencies.allowLockedDesktopControl?.() === true,
    );
  }

  /** The checks every input passes, whether it is relayed here or goes straight to the host. */
  private nativeInputGate(session: LiveSession): "allowed" | "denied" | "revoked" {
    if (!session.caller.allowed() || !allowsNative(session.caller) || this.controlRevoked(session))
      return "revoked";
    if (
      resolveHostDistribution().edition === "mac-app-store-host" ||
      session.caller.nativeInputAllowed?.() === false
    )
      return "denied";
    return session.grant === "desktop-control" ? "allowed" : "denied";
  }

  configuration() {
    const { config, password } = this.dependencies.store.read();
    return { config, hasPassword: password.length > 0 };
  }
  configure(config: DesktopGatewayConfig, password?: string) {
    this.dependencies.store.write(config, password);
    this.retireAll();
  }
  /**
   * Virtual-display state for an owner managing this host. A caller that
   * cannot manage never sees a capability, so the field is simply absent.
   */
  private virtualDisplayField(
    kind: DesktopCaller["kind"],
    canManage: boolean,
    allowed: () => boolean,
    source?: object,
  ): { virtualDisplay?: StreamVirtualDisplayCapability } {
    const capability =
      kind === "owner" && canManage && allowed()
        ? this.dependencies.native?.virtualDisplayCapability?.()
        : undefined;
    if (!capability) return {};
    const creationAllowed = this.dependencies.virtualDisplayAllowed?.() === true;
    if (!creationAllowed && !capability.activeScreenId) return {};
    return {
      virtualDisplay: {
        ...(creationAllowed
          ? capability
          : {
              state: "unsupported" as const,
              modes: [],
              maxDisplays: 1 as const,
              activeScreenId: capability.activeScreenId,
            }),
        // Removal belongs to the authenticated creator that still holds the lease.
        canRemove: Boolean(
          source &&
          this.virtualLease?.source === source &&
          this.virtualLease.screenId === capability.activeScreenId,
        ),
      },
    };
  }

  /** Capability absence keeps the previous engine's capture policy. */
  private nativeClipboardDescriptor(session: LiveSession): {
    nativeClipboard?: boolean;
    nativeClipboardSync?: boolean;
  } {
    if (!session.nativeClipboard) return {};
    return this.nativeCaptureCapabilities()?.nativeClipboardSync === true
      ? { nativeClipboard: true, nativeClipboardSync: true }
      : { nativeClipboard: true };
  }

  private nativeBitrateDescriptor(session: StreamSessionDescriptor): { liveBitrateUpdate?: true } {
    return session.liveBitrateUpdate ? { liveBitrateUpdate: true } : {};
  }

  private ownerClipboardSupported(kind: DesktopCaller["kind"]): boolean {
    return kind === "owner" && this.nativeCaptureCapabilities()?.nativeClipboard === true;
  }
  private ownerSessionClipboardSupported(caller: DesktopCaller): boolean {
    return this.ownerClipboardSupported(caller.kind) && caller.nativeClipboardAllowed?.() === true;
  }

  /** Only an owner, only where the host can cover, and only while the setting allows it. */
  private privacyCurtainOffered(kind: DesktopCaller["kind"]): boolean {
    return (
      kind === "owner" &&
      this.dependencies.privacyCurtainEnabled?.() === true &&
      this.dependencies.native?.privacyCurtainAvailable?.() === true &&
      this.dependencies.native.privacyCurtain !== undefined
    );
  }

  private nativeCaptureCapabilities(): StreamHostCapabilities | undefined {
    return this.dependencies.native?.getCapabilities?.();
  }

  private nativePointerModes(): Pick<StreamDesktopAvailability, "pointerModes"> {
    const capabilities = this.nativeCaptureCapabilities();
    const modes = capabilities?.pointerModes;
    if (capabilities?.directInput !== true || !this.dependencies.native?.grantDirectInput)
      return {};
    return modes && modes.length > 0 ? { pointerModes: [...modes] } : {};
  }

  /** This host's own screens answer for it. Null means the gateway path owns the answer. */
  private nativeAvailability(
    kind: DesktopCaller["kind"],
    screens: StreamDesktopScreen[],
    hostState: StreamDesktopAvailability["nativeHostState"],
    virtualField: { virtualDisplay?: StreamVirtualDisplayCapability },
    clipboardAllowed: boolean,
  ): StreamDesktopAvailability | null {
    if (screens.length === 0) return null;
    const videoPreferences = this.nativeCaptureCapabilities()?.videoPreferences;
    return {
      available: true,
      protocol: "native",
      reason: null,
      grant: "desktop-control",
      busy: false,
      screens,
      ...virtualField,
      nativeHostState: hostState,
      ...(this.nativeCaptureCapabilities()?.liveBitrateUpdate === true &&
      this.dependencies.native?.updateBitrate
        ? { liveBitrateUpdate: true as const }
        : {}),
      ...(clipboardAllowed && this.privacyCurtainOffered(kind)
        ? { privacyCurtain: true as const }
        : {}),
      ...(clipboardAllowed && this.ownerClipboardSupported(kind)
        ? {
            nativeClipboard: true,
            ...(this.nativeCaptureCapabilities()?.nativeClipboardSync === true
              ? { nativeClipboardSync: true }
              : {}),
          }
        : {}),
      systemAudio: true,
      ...(this.nativeCaptureCapabilities()?.directInput === true &&
      this.dependencies.native?.grantDirectInput
        ? { directInput: true as const }
        : {}),
      // COMPAT(pointerModes): only a host that also takes input over the media peer, because
      // relative motion and pen strokes are too frequent for the daemon relay.
      ...this.nativePointerModes(),
      quality: {
        maxBitrateKbps: 50_000,
        maxFrameRate: 120,
        dynamic: false,
        ...(videoPreferences ? { videoPreferences: [...videoPreferences] } : {}),
      },
    };
  }

  /** The saved external gateway is not part of this build; only native screens are offered. */
  private legacyAvailability(
    hostState: StreamDesktopAvailability["nativeHostState"],
    virtualField: { virtualDisplay?: StreamVirtualDisplayCapability },
  ): StreamDesktopAvailability {
    return {
      available: false,
      protocol: null,
      reason: "not-configured",
      ...virtualField,
      nativeHostState: hostState,
    };
  }

  async status(
    kind: DesktopCaller["kind"],
    allowed: () => boolean,
    canManage = kind === "owner",
    source?: object,
    nativeAllowed?: () => boolean,
  ): Promise<StreamDesktopAvailability> {
    if (kind === "viewer") return { available: false, protocol: null, reason: "access-denied" };
    if (kind === "owner" && canManage && allowed()) this.reconcileVirtualLease();
    const virtualField = this.virtualDisplayField(kind, canManage, allowed, source);
    if (!allowed())
      return { available: false, protocol: null, reason: "access-denied", ...virtualField };
    const screens = this.dependencies.native?.listDesktopScreens() ?? [];
    const hostState = nativeHostState(this.dependencies.native?.hasEngine?.(), screens.length);
    const native = this.nativeAvailability(kind, screens, hostState, virtualField, canManage);
    if (native)
      return nativeAllowed?.() === false
        ? { available: false, protocol: null, reason: "access-denied", nativeHostState: hostState }
        : native;
    return this.legacyAvailability(hostState, virtualField);
  }

  /**
   * A create counts only once the host advertises the exact screen as its
   * active virtual display. Anything else is rolled back.
   */
  private createdScreenIsActive(
    native: NonNullable<WholeDesktopService["dependencies"]["native"]>,
    screenId: string,
  ): boolean {
    if (native.virtualDisplayCapability?.()?.activeScreenId !== screenId) return false;
    return native
      .listDesktopScreens()
      .some((screen) => screen.id === screenId && screen.kind === "virtual");
  }

  /** Best-effort removal of a screen that failed verification. */
  private async discardCreatedScreen(
    native: NonNullable<WholeDesktopService["dependencies"]["native"]>,
    screenId: string,
  ): Promise<void> {
    await native.removeVirtualDisplay?.(screenId).catch(() => undefined);
  }

  async createVirtualDisplay(
    caller: Pick<DesktopCaller, "source" | "kind" | "allowed" | "signal"> & {
      onLeaseEnd?: () => void;
    },
    mode: StreamVirtualDisplaySelection,
  ): Promise<StreamVirtualDisplayCreateResult> {
    if (caller.kind !== "owner" || !caller.allowed() || caller.signal.aborted)
      return { status: "denied", code: "STREAM_ACCESS_DENIED" };
    if (this.dependencies.virtualDisplayAllowed?.() !== true)
      return { status: "denied", code: "STREAM_ACCESS_DENIED" };
    this.reconcileVirtualLease();
    if (this.virtualLease || this.virtualOpening || this.virtualRemoving)
      return { status: "denied", code: "STREAM_DESKTOP_BUSY", reason: "busy" };
    const native = this.dependencies.native;
    if (!native?.createVirtualDisplay)
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-ready" };
    this.virtualOpening = true;
    try {
      let result: StreamVirtualDisplayCreateResult;
      try {
        result = await native.createVirtualDisplay(mode);
      } catch {
        result = { status: "denied", code: "STREAM_UNAVAILABLE", reason: "create-failed" };
      }
      if (result.status !== "created") return result;
      if (!this.createdScreenIsActive(native, result.screenId)) {
        await this.discardCreatedScreen(native, result.screenId);
        return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "create-failed" };
      }
      // Keep creator cleanup custody even if authority is lost before admission.
      // A refused/unknown removal retains this exact lease and blocks another create.
      const lease = {
        source: caller.source,
        screenId: result.screenId,
        signal: caller.signal,
        onAbort: () => {
          void this.removeVirtualLease(result.screenId);
        },
        ...(caller.onLeaseEnd ? { onEnd: caller.onLeaseEnd } : {}),
      };
      this.virtualLease = lease;
      caller.signal.addEventListener("abort", lease.onAbort, { once: true });
      if (
        !caller.allowed() ||
        caller.signal.aborted ||
        this.dependencies.virtualDisplayAllowed?.() !== true
      ) {
        await this.removeVirtualLease(result.screenId);
        return { status: "denied", code: "STREAM_REVOKED" };
      }
      return result;
    } finally {
      this.virtualOpening = false;
    }
  }

  async removeVirtualDisplay(
    caller: Pick<DesktopCaller, "source" | "kind" | "allowed" | "signal">,
    screenId: string,
  ): Promise<StreamVirtualDisplayRemoveResult> {
    if (caller.kind !== "owner" || !caller.allowed() || caller.signal.aborted)
      return { status: "denied", code: "STREAM_ACCESS_DENIED" };
    this.reconcileVirtualLease();
    if (this.virtualLease?.screenId !== screenId || this.virtualLease.source !== caller.source)
      return { status: "denied", code: "STREAM_ACCESS_DENIED", reason: "not-owned" };
    return this.removeVirtualLease(screenId);
  }

  private async removeVirtualLease(screenId: string): Promise<StreamVirtualDisplayRemoveResult> {
    const lease = this.virtualLease;
    if (!lease || lease.screenId !== screenId)
      return { status: "denied", code: "STREAM_ACCESS_DENIED", reason: "not-owned" };
    if (this.virtualRemoving)
      return { status: "denied", code: "STREAM_DESKTOP_BUSY", reason: "busy" };
    this.virtualRemoving = true;
    for (const session of this.sessions.values())
      if (session.screenId === screenId) this.retire(session.id, "STREAM_REVOKED");
    let result: StreamVirtualDisplayRemoveResult;
    try {
      result = (await this.dependencies.native?.removeVirtualDisplay?.(screenId)) ?? {
        status: "denied",
        code: "STREAM_UNAVAILABLE",
        reason: "not-ready",
      };
    } catch {
      result = { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-ready" };
    } finally {
      this.virtualRemoving = false;
    }
    if (result.status === "removed" && this.virtualLease === lease) {
      this.virtualLease = null;
      lease.signal.removeEventListener("abort", lease.onAbort);
      lease.onEnd?.();
    }
    return result;
  }

  /** A timed-out Remove may still finish. Only trusted absence of this exact lease retires it. */
  private reconcileVirtualLease(): void {
    const lease = this.virtualLease;
    const native = this.dependencies.native;
    const capability = native?.virtualDisplayCapability?.();
    if (
      !lease ||
      !capability ||
      capability.activeScreenId === lease.screenId ||
      native?.listDesktopScreens().some((screen) => screen.id === lease.screenId)
    )
      return;
    this.virtualLease = null;
    lease.signal.removeEventListener("abort", lease.onAbort);
    lease.onEnd?.();
    for (const session of this.sessions.values())
      if (session.screenId === lease.screenId) this.retire(session.id, "STREAM_UNAVAILABLE");
  }

  /** The native helper owns crash cleanup; invalidate this daemon lease immediately. */
  engineLost(): void {
    const lease = this.virtualLease;
    if (!lease) return;
    this.virtualLease = null;
    lease.signal.removeEventListener("abort", lease.onAbort);
    lease.onEnd?.();
    for (const session of this.sessions.values())
      if (session.screenId === lease.screenId) this.retire(session.id, "STREAM_UNAVAILABLE");
  }
  async open(
    caller: DesktopCaller,
    input: {
      grant: StreamDesktopGrant;
      videoPreference?: StreamVideoPreference;
      systemAudio?: boolean;
      screenId?: string;
      maxWidth?: number;
      maxHeight?: number;
      maxBitrateKbps?: number;
      maxFrameRate?: number;
      mode?: "native" | "legacy";
    },
  ): Promise<StreamDesktopOpenResult> {
    const originalCaller = caller;
    caller = {
      ...originalCaller,
      allowed: () =>
        originalCaller.allowed() &&
        (input.grant !== "desktop-control" ||
          (originalCaller.controlAllowed?.() !== false &&
            originalCaller.controlPermitted?.() !== false)),
    };
    if (caller.kind === "viewer" || !caller.allowed() || caller.signal.aborted)
      return { status: "denied", code: "STREAM_ACCESS_DENIED" };
    if (this.sessions.size >= 8) return { status: "denied", code: "STREAM_UNAVAILABLE" };
    const screens = this.dependencies.native?.listDesktopScreens() ?? [];
    const nativeRoute = input.mode !== "legacy" && screens.length > 0;
    if (!nativeRoute && (input.mode === "native" || input.screenId !== undefined))
      return { status: "denied", code: "STREAM_UNAVAILABLE" };
    return this.openMetered(caller, input, nativeRoute, screens);
  }

  private async openMetered(
    caller: DesktopCaller,
    input: NativeOpenInput & { mode?: "native" | "legacy" },
    nativeRoute: boolean,
    screens: StreamDesktopScreen[],
  ): Promise<StreamDesktopOpenResult> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    caller.signal.addEventListener("abort", abort, { once: true });
    let id: string | undefined;
    const remoteTime =
      caller.remote && this.dependencies.remoteAccessTime
        ? await this.dependencies.remoteAccessTime
            .open(controller.signal, () => {
              controller.abort();
              if (id) this.retire(id, "STREAM_ACCESS_DENIED");
            })
            .catch(() => null)
        : undefined;
    if (remoteTime === null || caller.signal.aborted) {
      remoteTime?.release();
      caller.signal.removeEventListener("abort", abort);
      controller.abort();
      return { status: "denied", code: "STREAM_ACCESS_DENIED" };
    }
    const meteredCaller: DesktopCaller = {
      ...caller,
      signal: controller.signal,
      allowed: () => caller.allowed() && (remoteTime?.allowed() ?? true),
      ended: (sessionId, code) => {
        remoteTime?.release();
        caller.signal.removeEventListener("abort", abort);
        caller.ended(sessionId, code);
      },
    };
    try {
      const result = nativeRoute
        ? await this.openNative(meteredCaller, input, screens)
        : await this.openLegacy(meteredCaller, input);
      if (result.status === "opened") id = result.session.sessionId;
      else {
        remoteTime?.release();
        caller.signal.removeEventListener("abort", abort);
      }
      return result;
    } catch (error) {
      remoteTime?.release();
      caller.signal.removeEventListener("abort", abort);
      controller.abort();
      throw error;
    }
  }

  private async openLegacy(
    _caller: DesktopCaller,
    _input: { grant: StreamDesktopGrant; maxWidth?: number; maxHeight?: number },
  ): Promise<StreamDesktopOpenResult> {
    return { status: "denied", code: "STREAM_UNAVAILABLE" };
  }
  /** A failed relay ICE lookup is not fatal: host candidates can still connect. */
  private async relayIceServers(): Promise<StreamIceServer[]> {
    try {
      return (await this.dependencies.nativeIceServers?.()) ?? [];
    } catch {
      return [];
    }
  }

  /**
   * Queues one signalling message until the join token is redeemed. An offer
   * can arrive before attach, and an oversized queue retires the session.
   */
  private bufferPendingSignal(id: string, session: LiveSession, signal: StreamSignal): void {
    const signalBytes = JSON.stringify(signal).length;
    if (session.pendingBytes + signalBytes > 512_000) {
      this.retire(id, "STREAM_UNAVAILABLE");
      return;
    }
    session.pendingBytes += signalBytes;
    this.pendingSignals.set(id, [...(this.pendingSignals.get(id) ?? []), signal]);
  }

  /** Retires a native session whose caller lost access or whose engine session vanished. */
  private watchNativeSession(
    id: string,
    session: LiveSession,
    caller: DesktopCaller,
    engine: NonNullable<WholeDesktopService["dependencies"]["native"]>,
    openedAt: number,
  ): ReturnType<typeof setInterval> {
    return setInterval(() => {
      if (!caller.allowed() || !allowsNative(caller) || caller.signal.aborted) {
        this.retire(id, "STREAM_REVOKED");
        return;
      }
      if (!engine.getSession(id)) {
        this.retire(id, "STREAM_UNAVAILABLE");
        return;
      }
      if (!session.attached && Date.now() - openedAt > 15_000)
        this.retire(id, "STREAM_UNAVAILABLE");
    }, 1000);
  }

  private async openNative(
    caller: DesktopCaller,
    input: NativeOpenInput,
    screens: StreamDesktopScreen[],
  ): Promise<StreamDesktopOpenResult> {
    if (!allowsNative(caller)) return { status: "denied", code: "STREAM_ACCESS_DENIED" };
    const engine = this.dependencies.native!;
    const screen =
      input.screenId === undefined
        ? screens[0]
        : screens.find((entry) => entry.id === input.screenId);
    if (!screen) return { status: "denied", code: "STREAM_SIBLING_DENIED" };
    if (this.virtualRemoving && screen.id === this.virtualLease?.screenId)
      return { status: "denied", code: "STREAM_DESKTOP_BUSY" };
    const relayIce: StreamIceServer[] = await this.relayIceServers();
    if (!caller.allowed() || !allowsNative(caller) || caller.signal.aborted)
      return { status: "denied", code: "STREAM_REVOKED" };
    if (this.sessions.size >= 8) return { status: "denied", code: "STREAM_UNAVAILABLE" };
    const opened = engine.openDesktopSession(
      nativeOpenRequest(
        input,
        screen.id,
        relayIce,
        () => this.dependencies.allowLockedDesktopControl?.() === true,
        this.nativeCaptureCapabilities(),
        caller.kind,
      ),
    );
    if (opened.status === "denied") return opened;
    const id = opened.session.sessionId;
    const openedAt = Date.now();
    const abort = new AbortController();
    const stop = () => this.stop(caller.source, id);
    const session: LiveSession = {
      id,
      token: randomUUID(),
      caller,
      grant: input.grant,
      screenId: screen.id,
      abort,
      attached: false,
      pending: [],
      pendingBytes: 0,
      unacknowledged: 0,
      detach: () => caller.signal.removeEventListener("abort", stop),
    };
    // The watcher reads the session it is stored on, so it can only start once
    // the object exists. Nothing may replay a signal before this block ends.
    const timer = this.watchNativeSession(id, session, caller, engine, openedAt);
    timer.unref?.();
    session.timer = timer;
    this.sessions.set(id, session);
    // Binding may synchronously replay an offer. Make retirement own the engine
    // session before that callback can reject an oversized pending signal.
    session.nativeClipboard = this.ownerSessionClipboardSupported(caller);
    session.native = { session: opened.session, unbind: () => {} };
    if (opened.session.directInput) {
      session.directInput = setInterval(
        () => this.confirmDirectInput(session),
        DIRECT_INPUT_RENEW_MS,
      );
      session.directInput.unref?.();
    }
    try {
      const unbind = engine.bindViewer(id, (signal) => {
        if (!this.sessions.has(id) || !caller.allowed() || !allowsNative(caller)) return;
        if (session.attached) {
          caller.signalNative?.(id, signal);
          return;
        }
        this.bufferPendingSignal(id, session, signal);
      });
      if (!this.sessions.has(id)) {
        unbind();
        return { status: "denied", code: "STREAM_UNAVAILABLE" };
      }
      session.native.unbind = unbind;
    } catch {
      this.retire(id, "STREAM_UNAVAILABLE");
      return { status: "denied", code: "STREAM_UNAVAILABLE" };
    }
    caller.signal.addEventListener("abort", stop, { once: true });
    return {
      status: "opened",
      session: {
        sessionId: id,
        protocol: "native",
        ...this.nativeBitrateDescriptor(opened.session),
        grant: input.grant,
        clipboard: false,
        ...this.nativeClipboardDescriptor(session),
        textInput: opened.session.textInput,
        ...(opened.session.directInput ? { directInput: true as const } : {}),
        screenId: screen.id,
        transport: session.token,
        ...(opened.session.iceServers ? { iceServers: opened.session.iceServers } : {}),
      },
    };
  }
  private readonly pendingSignals = new Map<string, StreamSignal[]>();
  attach(source: object, id: string, token: string) {
    const session = this.sessions.get(id);
    if (
      !session ||
      session.caller.source !== source ||
      !session.caller.allowed() ||
      (session.native && !allowsNative(session.caller)) ||
      session.token !== token ||
      session.attached
    )
      return false;
    session.attached = true;
    session.token = "";
    for (const signal of this.pendingSignals.get(id) ?? [])
      session.caller.signalNative?.(id, signal);
    this.pendingSignals.delete(id);
    for (const instruction of session.pending) this.deliver(session, instruction);
    session.pending = [];
    session.pendingBytes = 0;
    this.confirmDirectInput(session);
    return true;
  }
  input(source: object, id: string, instructions: DesktopInstructions) {
    const session = this.sessions.get(id);
    if (!session || session.caller.source !== source) return false;
    if (session.native) return false;
    if (!session.caller.allowed() || this.controlRevoked(session)) {
      this.retire(id, "STREAM_REVOKED");
      return false;
    }
    const { config } = this.dependencies.store.read();
    if (
      !session.attached ||
      !DesktopInstructionsSchema.safeParse(instructions).success ||
      !instructions.every((i) =>
        allowsDesktopInstruction(i, session.grant === "desktop-control", config.clipboard),
      )
    ) {
      this.retire(id, "STREAM_INPUT_DENIED");
      return false;
    }
    for (const instruction of instructions) {
      if (!this.acceptClipboard(session, instruction)) {
        this.retire(id, "STREAM_INPUT_DENIED");
        return false;
      }
    }
    if (instructions.some((i) => i[0] === "sync")) session.unacknowledged = 0;
    if (instructions.some((i) => i[0] === "disconnect")) {
      this.retire(id, "STREAM_REVOKED");
      return true;
    }
    return true;
  }
  private nativeClipboardDenial(
    session: LiveSession,
    operation: "read" | "write",
    authorized: boolean,
    text?: string,
    extras?: NativeClipboardExtras,
  ): StreamDenialCode | undefined {
    if (
      authorized !== true ||
      session.caller.kind !== "owner" ||
      session.caller.nativeClipboardAllowed?.() !== true
    )
      return "STREAM_ACCESS_DENIED";
    const shape = clipboardRequestRejection(session.grant, operation, text, extras);
    if (shape) return shape;
    if (
      needsClipboardSync(extras) &&
      this.nativeCaptureCapabilities()?.nativeClipboardSync !== true
    )
      return "STREAM_UNAVAILABLE";
    if ((extras?.auto === true || extras?.sync === true) && !this.takeAutoClipboardSlot(session))
      return "STREAM_UNAVAILABLE";
    if (
      !session.nativeClipboard ||
      this.nativeCaptureCapabilities()?.nativeClipboard !== true ||
      !this.dependencies.native?.clipboard ||
      session.clipboardBusy
    )
      return "STREAM_UNAVAILABLE";
    return undefined;
  }

  /** At most 40 automatic-sync operations a minute per session, whatever the viewer sends. */
  private takeAutoClipboardSlot(session: LiveSession): boolean {
    const now = Date.now();
    const times = (session.autoClipboardTimes ??= []).filter((at) => now - at < 60_000);
    session.autoClipboardTimes = times;
    if (times.length >= 40) return false;
    times.push(now);
    return true;
  }

  async nativeClipboard(
    source: object,
    id: string,
    operation: "read" | "write",
    authorized: boolean,
    text?: string,
    extras?: NativeClipboardExtras,
  ): Promise<NativeClipboardResult> {
    const session = this.sessions.get(id);
    const denied = (code: StreamDenialCode): NativeClipboardResult => ({ status: "denied", code });
    if (!session || !session.native || !session.attached || session.caller.source !== source)
      return denied("STREAM_REVOKED");
    const fresh = () =>
      this.sessions.get(id) === session &&
      !session.abort.signal.aborted &&
      !session.caller.signal.aborted &&
      session.caller.allowed() &&
      allowsNative(session.caller) &&
      session.caller.nativeInputAllowed?.() !== false &&
      session.caller.nativeClipboardAllowed?.() === true &&
      Boolean(this.dependencies.native?.getSession(id));
    if (!fresh()) return denied("STREAM_REVOKED");
    const rejection = this.nativeClipboardDenial(session, operation, authorized, text, extras);
    if (rejection) return denied(rejection);
    session.clipboardBusy = true;
    try {
      const result = await (extras === undefined
        ? this.dependencies.native!.clipboard!(id, operation, text)
        : this.dependencies.native!.clipboard!(id, operation, text, extras));
      if (!fresh() || this.nativeCaptureCapabilities()?.nativeClipboard !== true)
        return denied("STREAM_REVOKED");
      if (!clipboardResultAllowed(result, operation, extras)) return denied("STREAM_UNAVAILABLE");
      return result;
    } catch {
      return denied("STREAM_UNAVAILABLE");
    } finally {
      session.clipboardBusy = false;
    }
  }

  async updateBitrate(
    source: object,
    id: string,
    maxBitrateKbps: number | null,
  ): Promise<StreamBitrateResult> {
    const session = this.sessions.get(id);
    const denied = (code: StreamDenialCode): StreamBitrateResult => ({ status: "denied", code });
    if (
      !session ||
      !session.native ||
      !session.attached ||
      session.caller.source !== source ||
      session.caller.kind === "viewer"
    )
      return denied("STREAM_REVOKED");
    const fresh = () => {
      const current = this.dependencies.native?.getSession(id);
      return (
        this.sessions.get(id) === session &&
        !session.abort.signal.aborted &&
        !session.caller.signal.aborted &&
        session.caller.allowed() &&
        allowsNative(session.caller) &&
        current?.sourceId === session.screenId &&
        current?.grant === session.native!.session.grant &&
        this.dependencies.native
          ?.listDesktopScreens()
          .some((screen) => screen.id === session.screenId)
      );
    };
    if (!fresh()) return denied("STREAM_REVOKED");
    if (!StreamBitrateKbpsSchema.safeParse(maxBitrateKbps).success)
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "invalid" };
    if (
      !session.native.session.liveBitrateUpdate ||
      this.nativeCaptureCapabilities()?.liveBitrateUpdate !== true ||
      !this.dependencies.native?.updateBitrate
    )
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unsupported" };
    try {
      const result = await this.dependencies.native.updateBitrate(id, maxBitrateKbps);
      if (!fresh() || this.nativeCaptureCapabilities()?.liveBitrateUpdate !== true)
        return denied("STREAM_REVOKED");
      return this.validateBitrateResult(result, maxBitrateKbps);
    } catch {
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" };
    }
  }

  private validateBitrateResult(
    result: unknown,
    maxBitrateKbps: number | null,
  ): StreamBitrateResult {
    const parsed = StreamBitrateResultSchema.safeParse(result);
    if (
      !parsed.success ||
      (parsed.data.status === "applied" &&
        (parsed.data.maxBitrateKbps !== maxBitrateKbps ||
          parsed.data.effectiveMaxBitrateKbps > (maxBitrateKbps ?? 50_000)))
    )
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" };
    return parsed.data;
  }

  /**
   * Person-only: no agent tool or agent path reaches this. The session must be an attached native
   * session of an owner that holds desktop control, and every exit path lifts the cover.
   */
  async privacyCurtain(
    source: object,
    id: string,
    action: StreamDesktopPrivacyCurtainAction,
  ): Promise<StreamDesktopPrivacyCurtainResult> {
    const session = this.sessions.get(id);
    if (!session || !session.native || !session.attached || session.caller.source !== source)
      return curtainDenied("STREAM_REVOKED");
    const refused = this.curtainRefusal(session, action);
    if (refused) return refused;
    if (action === "status") return this.curtainStatus(session);
    if (action === "release") return this.curtainRelease(id);
    return this.curtainEngage(session);
  }

  /** Why this session may not use the cover right now, or null when it may. */
  private curtainRefusal(
    session: LiveSession,
    action: StreamDesktopPrivacyCurtainAction,
  ): StreamDesktopPrivacyCurtainResult | null {
    if (session.caller.kind !== "owner") return curtainDenied("STREAM_ACCESS_DENIED");
    const gate = this.nativeInputGate(session);
    if (gate === "revoked") {
      this.retire(session.id, "STREAM_REVOKED");
      return curtainDenied("STREAM_REVOKED");
    }
    if (gate === "denied" || session.caller.inputPermitted?.() === false)
      return curtainDenied("STREAM_INPUT_DENIED");
    const native = this.dependencies.native;
    if (!native?.privacyCurtain || native.privacyCurtainAvailable?.() !== true)
      return curtainDenied("STREAM_UNAVAILABLE", "unsupported");
    if (action !== "release" && this.dependencies.privacyCurtainEnabled?.() !== true)
      return curtainDenied("STREAM_UNAVAILABLE", "disabled");
    return null;
  }

  private async curtainStatus(session: LiveSession): Promise<StreamDesktopPrivacyCurtainResult> {
    if (this.curtainHolder !== session.id) return { status: "applied", active: false };
    const current = await this.askCurtain("status");
    if (!this.curtainStillHeldBy(session)) return curtainDenied("STREAM_REVOKED");
    if (current.status === "applied" && !current.active) this.forgetCurtain();
    return { status: "applied", active: current.status !== "applied" || current.active };
  }

  private curtainRelease(id: string): StreamDesktopPrivacyCurtainResult {
    // Another session's cover is not this session's to lift.
    if (this.curtainHolder !== null && this.curtainHolder !== id)
      return { status: "applied", active: true };
    this.releaseCurtain();
    return { status: "applied", active: false };
  }

  private async curtainEngage(session: LiveSession): Promise<StreamDesktopPrivacyCurtainResult> {
    if (this.curtainHolder !== null && this.curtainHolder !== session.id)
      return curtainDenied("STREAM_UNAVAILABLE", "unavailable");
    const result = await this.askCurtain("engage");
    if (!this.curtainStillHeldBy(session)) {
      // Lost while the helper worked: never leave a cover for a session that is gone.
      this.releaseCurtain();
      return curtainDenied("STREAM_REVOKED");
    }
    if (result.status !== "applied" || !result.active) {
      this.releaseCurtain();
      return result.status === "denied"
        ? result
        : curtainDenied("STREAM_UNAVAILABLE", "unavailable");
    }
    this.holdCurtain(session.id);
    return result;
  }

  private async askCurtain(
    action: StreamDesktopPrivacyCurtainAction,
  ): Promise<StreamDesktopPrivacyCurtainResult> {
    try {
      const native = this.dependencies.native;
      if (!native?.privacyCurtain) return curtainDenied("STREAM_UNAVAILABLE", "unsupported");
      return await native.privacyCurtain(action);
    } catch {
      return curtainDenied("STREAM_UNAVAILABLE", "unknown");
    }
  }

  private nativeInputOpen(session: LiveSession): boolean {
    return (
      session.caller.allowed() &&
      !session.caller.signal.aborted &&
      this.nativeInputGate(session) === "allowed" &&
      this.dependencies.privacyCurtainEnabled?.() === true
    );
  }

  private curtainStillHeldBy(session: LiveSession): boolean {
    return this.sessions.get(session.id) === session && this.nativeInputOpen(session);
  }

  private holdCurtain(id: string): void {
    this.curtainHolder = id;
    if (this.curtainRenewal) return;
    this.curtainRenewal = setInterval(() => this.renewCurtain(), PRIVACY_CURTAIN_RENEW_MS);
    this.curtainRenewal.unref?.();
  }

  /** The cover lasts only while its session, its authority and its setting all hold. */
  private renewCurtain(): void {
    const holder = this.curtainHolder === null ? undefined : this.sessions.get(this.curtainHolder);
    if (!holder || !this.nativeInputOpen(holder)) {
      this.releaseCurtain();
      return;
    }
    void this.askCurtain("engage").then((result) => {
      // Dismissed at the machine or lost by the helper: the host is visible again.
      if (result.status === "applied" && !result.active) this.forgetCurtain();
      return undefined;
    });
  }

  private forgetCurtain(): void {
    this.curtainHolder = null;
    clearInterval(this.curtainRenewal);
    this.curtainRenewal = undefined;
  }

  /** Lifts the cover now. Safe to call when none is up. */
  private releaseCurtain(): void {
    const held = this.curtainHolder !== null;
    this.forgetCurtain();
    if (held || this.dependencies.native?.privacyCurtainAvailable?.() === true)
      this.dependencies.native?.releasePrivacyCurtain?.();
  }

  /** The setting turned off, or the engine lost the capability: the cover lifts at once. */
  reconcilePrivacyCurtain(): void {
    if (
      this.curtainHolder !== null &&
      (this.dependencies.privacyCurtainEnabled?.() !== true ||
        this.dependencies.native?.privacyCurtainAvailable?.() !== true)
    )
      this.releaseCurtain();
  }

  nativeInput(source: object, id: string, event: StreamInputEvent): boolean {
    const session = this.sessions.get(id);
    if (!session || !session.native || session.caller.source !== source || !session.attached)
      return false;
    const gate = this.nativeInputGate(session);
    if (gate === "revoked") {
      this.retire(id, "STREAM_REVOKED");
      return false;
    }
    if (gate === "denied") return false;
    if (event.kind === "text") {
      if (session.native.session.textInput !== true) return false;
      const text = normalizeStreamText(event.text);
      if (text === null) return false;
      return (
        this.dependencies.native?.sendInput(
          id,
          { kind: "text", text },
          this.dependencies.allowLockedDesktopControl?.() === true,
        ).status === "accepted"
      );
    }
    if (event.kind === "pointer" && event.space !== "normalized") return false;
    return (
      this.dependencies.native?.sendInput(
        id,
        event,
        this.dependencies.allowLockedDesktopControl?.() === true,
      ).status === "accepted"
    );
  }
  nativeSignal(source: object, id: string, signal: StreamSignal): boolean {
    const session = this.sessions.get(id);
    if (!session || !session.native || session.caller.source !== source || !session.attached)
      return false;
    if (!session.caller.allowed()) {
      this.retire(id, "STREAM_REVOKED");
      return false;
    }
    if (!allowsNative(session.caller)) {
      this.retire(id, "STREAM_REVOKED");
      return false;
    }
    return this.dependencies.native?.signalSession(id, signal) ?? false;
  }
  private acceptClipboard(session: LiveSession, [opcode, stream, data]: string[]) {
    if (opcode === "clipboard") {
      if (session.clipboard) return false;
      session.clipboard = { stream: stream!, bytes: 0 };
    } else if (opcode === "blob" || opcode === "end") {
      if (session.clipboard?.stream !== stream) return false;
      if (opcode === "end") session.clipboard = undefined;
      else {
        session.clipboard.bytes += Buffer.byteLength(data!, "base64");
        if (session.clipboard.bytes > 1_048_576) return false;
      }
    }
    return true;
  }
  stop(source: object, id: string): boolean {
    if (this.sessions.get(id)?.caller.source !== source) return false;
    this.retire(id, "STREAM_REVOKED");
    return true;
  }
  private deliver(session: LiveSession, instruction: string[]) {
    if (this.sessions.has(session.id) && session.caller.allowed())
      session.caller.data(session.id, [instruction]);
  }
  private retire(id: string, code: StreamDenialCode) {
    const session = this.sessions.get(id);
    if (!session) return;
    this.sessions.delete(id);
    if (this.curtainHolder === id) this.releaseCurtain();
    clearInterval(session.timer);
    clearInterval(session.directInput);
    session.detach();
    session.abort.abort();
    session.native?.unbind();
    if (session.native) this.dependencies.native?.closeSession(id);
    this.pendingSignals.delete(id);
    session.pending = [];
    session.caller.ended(id, code);
  }
  private retireAll() {
    for (const id of this.sessions.keys()) this.retire(id, "STREAM_REVOKED");
  }
  close() {
    this.releaseCurtain();
    if (this.virtualLease) void this.removeVirtualLease(this.virtualLease.screenId);
    this.retireAll();
  }
}
