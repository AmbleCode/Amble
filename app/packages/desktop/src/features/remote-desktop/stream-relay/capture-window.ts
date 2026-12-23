import type {
  StreamIceServer,
  StreamInputEvent,
  StreamInputOutcome,
  StreamSignal,
  StreamWindowSizeRequest,
  StreamWindowSizeResult,
  StreamVideoPreference,
  StreamBitrateResult,
} from "@getpaseo/protocol/remote-desktop";
import type { ElevatedViewerMessage } from "@getpaseo/protocol/desktop-elevated-channel";
import type { GamepadViewerMessage } from "@getpaseo/protocol/desktop-gamepad-channel";
import type {
  StreamCaptureEndReason,
  StreamCaptureHandle,
  StreamCapturePipeline,
  StreamCaptureStart,
} from "./engine.js";
import type { CaptureTarget } from "./source-registry.js";
import type { PortalFrame } from "./virtual-display/linux-portal-frame.js";
import type { SecureDesktopSelection } from "./windows-secure-desktop/index.js";

/**
 * Capture-window orchestration for the Amble-native host pipeline.
 *
 * The hidden Electron window that runs `getDisplayMedia` + `RTCPeerConnection`
 * is injected as a `CaptureWindowFactory`, and OS input injection enters
 * through an `CaptureInputSink`. This module owns the session lifecycle only:
 * resolve the opaque source host-side, boot the window, wait for a bounded
 * readiness signal, forward input, and tear the window down on stop, revoke or
 * self-ended capture. Electron never leaks into the engine or the daemon.
 */

export type CaptureWindowChannel = "capture.ready" | "capture.failed" | "capture.ended";

/** Host-clamped per-session media limits. Applied before the capture starts. */
export interface CaptureWindowLimits {
  maxWidth?: number;
  maxHeight?: number;
  maxBitrateKbps?: number;
  maxFrameRate?: number;
  videoPreference?: StreamVideoPreference;
}

export interface CaptureWindowHandle {
  updateBitrate?(maxBitrateKbps: number | null): Promise<StreamBitrateResult>;
  /** Loads the capture page. Resolves when the renderer document is usable. */
  load(): Promise<void>;
  /** Points the media handler at a host source id. Never sent to the viewer. */
  selectSource(
    rawSourceId: string,
    displayId?: string,
    viewOnly?: boolean,
    allowLockedDesktop?: boolean,
  ): void;
  /** Stores the limits the page applies to `getUserMedia` and the sender. */
  setLimits(limits: CaptureWindowLimits): void;
  /** Stores the ICE servers the page uses for its peer connection. */
  setIceServers(servers: readonly StreamIceServer[]): void;
  on(channel: CaptureWindowChannel, listener: () => void): () => void;
  /** WebRTC signals from the capture page (host offer, ICE candidates). */
  onSignal(listener: (signal: StreamSignal) => void): () => void;
  /** WebRTC signals to the capture page (viewer answer, ICE candidates). */
  sendSignal(signal: StreamSignal): void;
  /** Asks the page to open a direct input channel with its offer. Set before `load`. */
  setDirectInput?(enabled: boolean): void;
  /** Tells the viewer, on that channel, whether Windows is protecting the window under input. */
  setInputProtected?(value: boolean): void;
  /** Validated input events received on that channel. */
  onInput?(listener: (event: StreamInputEvent) => void): () => void;
  /** Bounded elevated-input messages received on that channel (COMPAT(elevatedChannel)). */
  onElevated?(listener: (message: ElevatedViewerMessage) => void): () => void;
  /** One elevated-input message for the viewer, on that channel. */
  sendElevated?(text: string): void;
  /** Bounded gamepad messages received on that channel (COMPAT(gamepadChannel)). */
  onGamepad?(listener: (message: GamepadViewerMessage) => void): () => void;
  /** One gamepad message for the viewer, on that channel. */
  sendGamepad?(text: string): void;
  /**
   * COMPAT(peerState): optional. Reports the capture page's peer connection
   * state. A factory that does not implement it keeps the legacy behavior in
   * which only the engine's session lifecycle governs input.
   *
   * `disconnected` releases held input at once and refuses new input until the
   * same peer is `connected` again, because injected input for a peer that is
   * not carrying media would act on a host the viewer cannot see. `failed` ends
   * the capture. `new`, `connecting` and any unrecognized value never widen or
   * narrow authorization: they only ever leave the current decision in place.
   */
  onPeerState?(listener: (state: string) => void): () => void;
  close(): void;
}

export interface CaptureWindowFactory {
  liveBitrateUpdate?: true;
  create(options?: {
    portalFrames?: PortalCaptureFrames;
    systemAudio?: boolean;
    secureDesktop?: SecureDesktopSelection;
  }): Promise<CaptureWindowHandle>;
}

/** Local consented frame producer; no source identity or FD crosses WebRTC. */
export interface PortalCaptureFrames {
  readonly sessionId: string;
  attach(receiver: (frame: PortalFrame) => void): () => void;
  ack(sessionId: string, sequence: number): boolean;
}

/** OS-level pointer/keyboard injection behind a platform-owned sink. */
export interface CaptureInputSink {
  applyInput(sessionId: string, event: StreamInputEvent): StreamInputOutcome;
  /**
   * Binds a session to its resolved capture target so normalized pointer input
   * can be mapped into that exact window's client rectangle. Optional: sinks without
   * a mapping deny normalized pointer events instead.
   */
  startSession?(
    sessionId: string,
    target: {
      label?: string;
      rawSourceId?: string;
      portalLeaseId?: string;
      screenBounds?: { x: number; y: number; width: number; height: number };
      onUnavailable?: () => void;
      /** Input met, or left, a window the OS protects from it. Control is unaffected. */
      onProtected?: (value: boolean) => void;
    },
  ): void | boolean | Promise<void | boolean>;
  /** Releases the binding; safe to call for a session that never bound. */
  endSession?(sessionId: string): void;
  close?(): void;
}

export interface WindowCapturePipelineOptions {
  windows: CaptureWindowFactory;
  input: CaptureInputSink;
  windowSizes?: {
    bind(sessionId: string, rawSourceId: string): void;
    resize(sessionId: string, size: StreamWindowSizeRequest): Promise<StreamWindowSizeResult>;
    endSession(sessionId: string): void;
  };
  /** Opaque id -> resolved capture target. A null result fails closed. */
  resolveSource(sourceId: string): CaptureTarget | null;
  /**
   * Screen-topology owner, optional so a host without one keeps its current
   * behavior. When present, a screen session rebinds its input binding from the
   * exact revalidated target instead of injecting through stale geometry.
   */
  screenTopology?: ScreenTopologySource;
  /** Only a portal pipeline may admit its exact currently-owned lease. */
  authorizePortalLease?: (leaseId: string) => boolean;
  readyTimeoutMs?: number;
}

/** Minimal seam a screen-topology owner must expose to the pipeline. */
export interface ScreenTopologySource {
  /** Fires when targets become unconfirmed and again once they are revalidated. */
  onDesktopTopologyChange(listener: () => void): () => void;
  /** Exact current target for an opaque id; null while uncertain or removed. */
  resolveTarget(sourceId: string): CaptureTarget | null;
}

const DEFAULT_READY_TIMEOUT_MS = 15000;

interface ScreenBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A screen identity plus finite positive geometry, or nothing. */
interface ConfirmedMapping {
  displayId: string;
  rawSourceId: string;
  screenBounds: ScreenBounds;
}

function finiteBounds(value: ScreenBounds | undefined): ScreenBounds | null {
  if (!value) return null;
  const { x, y, width, height } = value;
  if (![x, y, width, height].every((part) => Number.isFinite(part))) return null;
  // A zero or negative area cannot be mapped into, so it is not a mapping.
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

/**
 * Only an exactly identified screen with finite positive bounds is a usable
 * mapping. Anything else is uncertainty, and uncertainty denies input.
 */
function confirmedMapping(target: CaptureTarget | null): ConfirmedMapping | null {
  if (!target || target.displayId === undefined) return null;
  if (!target.rawSourceId.startsWith("screen:")) return null;
  const screenBounds = finiteBounds(target.screenBounds);
  if (!screenBounds) return null;
  return { displayId: target.displayId, rawSourceId: target.rawSourceId, screenBounds };
}

/** Exact equality: one pixel or one display-id change is a different mapping. */
function sameMapping(a: ConfirmedMapping, b: ConfirmedMapping): boolean {
  return (
    a.displayId === b.displayId &&
    a.rawSourceId === b.rawSourceId &&
    a.screenBounds.x === b.screenBounds.x &&
    a.screenBounds.y === b.screenBounds.y &&
    a.screenBounds.width === b.screenBounds.width &&
    a.screenBounds.height === b.screenBounds.height
  );
}

/**
 * True when a fresh mapping still describes the screen this session captured.
 * A different display or a different Electron source for it would diverge from
 * the still-running capture, so it is never treated as the same surface.
 */
function sameSelectedScreen(selected: CaptureTarget, fresh: ConfirmedMapping): boolean {
  return selected.displayId === fresh.displayId && selected.rawSourceId === fresh.rawSourceId;
}

/**
 * Tracks what a session believes it is holding, and releases it exactly.
 *
 * A held key is stored as the exact event that pressed it. Releasing a
 * reconstructed `{ key }` would drop the physical code, and a keyup can report
 * a different key than its keydown (Shift turns "a" into "A"), so release
 * replays the stored event rather than rebuilding one.
 */
function createHeldInputLedger(input: CaptureInputSink, sessionId: string): HeldInputLedger {
  const keys = new Map<string, StreamInputEvent & { kind: "key" }>();
  const buttons = new Map<string, StreamInputEvent & { kind: "pointer" | "pointer-relative" }>();
  // A pen or touch contact stays down until its own lift, so release ends it with a cancel, which
  // injects no click and no stroke end that nobody completed.
  const contacts = new Map<string, StreamInputEvent & { kind: "pen" | "touch" }>();
  const release = () => {
    for (const event of keys.values()) input.applyInput(sessionId, { ...event, down: false });
    for (const event of buttons.values()) input.applyInput(sessionId, { ...event, down: false });
    for (const event of contacts.values())
      input.applyInput(sessionId, { ...event, phase: "cancel" });
    keys.clear();
    buttons.clear();
    contacts.clear();
  };
  const trackKey = (event: StreamInputEvent & { kind: "key" }) => {
    const identity = event.code ?? event.key;
    if (event.down !== false) {
      keys.set(identity, event);
      return;
    }
    if (keys.delete(identity)) return;
    // A keyup may omit the code its keydown reported; a name match still has to
    // end the press rather than leaving it held on the host.
    for (const [stored, value] of Array.from(keys))
      if (value.key === event.key) keys.delete(stored);
  };
  return {
    release,
    track: (event) => {
      if (event.kind === "key") {
        trackKey(event);
        return;
      }
      if (event.kind === "pen" || event.kind === "touch") {
        const identity = event.kind === "pen" ? "pen" : `touch:${event.id}`;
        if (event.phase === "down") contacts.set(identity, event);
        else if (event.phase === "up" || event.phase === "cancel") contacts.delete(identity);
        else if (contacts.has(identity)) contacts.set(identity, event);
        return;
      }
      if (
        (event.kind !== "pointer" && event.kind !== "pointer-relative") ||
        event.down === undefined
      )
        return;
      const button = event.button ?? "left";
      if (event.down) buttons.set(button, event);
      else buttons.delete(button);
    },
  };
}

/** The native input binding for one freshly resolved capture target. */
function initialBinding(
  target: CaptureTarget,
  onUnavailable: () => void,
  onProtected: (value: boolean) => void,
): Parameters<NonNullable<CaptureInputSink["startSession"]>>[1] {
  return {
    rawSourceId: target.rawSourceId,
    ...(target.portalLeaseId !== undefined ? { portalLeaseId: target.portalLeaseId } : {}),
    ...(target.label !== undefined ? { label: target.label } : {}),
    ...(target.screenBounds !== undefined ? { screenBounds: target.screenBounds } : {}),
    onUnavailable,
    onProtected,
  };
}

/** Host-clamped media limits for the capture page, omitting absent ones. */
function clampedLimits(input: StreamCaptureStart): CaptureWindowLimits {
  return {
    ...(input.maxWidth !== undefined ? { maxWidth: input.maxWidth } : {}),
    ...(input.maxHeight !== undefined ? { maxHeight: input.maxHeight } : {}),
    ...(input.maxBitrateKbps !== undefined ? { maxBitrateKbps: input.maxBitrateKbps } : {}),
    ...(input.maxFrameRate !== undefined ? { maxFrameRate: input.maxFrameRate } : {}),
    ...(input.videoPreference !== undefined ? { videoPreference: input.videoPreference } : {}),
  };
}

/** What one reported peer state means for input authorization. */
type PeerStateAction = "connected" | "disconnected" | "failed" | "unchanged";

/**
 * `new`, `connecting` and anything unrecognized are `unchanged`: they never
 * widen or narrow authorization, so only an explicit connected/disconnected
 * pair can re-enable a session that `disconnected` refused.
 */
export function peerStateAction(state: string): PeerStateAction {
  if (state === "connected") return "connected";
  if (state === "disconnected") return "disconnected";
  if (state === "failed") return "failed";
  return "unchanged";
}

/** What one session believes it is holding, and its exact release. */
interface HeldInputLedger {
  /** Releases every held key and button in the order they were pressed. */
  release(): void;
  /** Records an accepted press/release so a later release is exact. */
  track(event: StreamInputEvent): void;
}

/** Everything one session's topology guard needs from the pipeline. */
interface ScreenTopologyGuardDeps {
  topology: ScreenTopologySource;
  sessionId: string;
  sourceId: string;
  /** The exact target this session is capturing and bound to. */
  selected: CaptureTarget;
  releaseHeldInput(): void;
  unbind(): void;
  isEnded(): boolean;
  onSuspend(): void;
  onResume(): void;
}

/** The guard's public surface: subscribe, then confirm the initial binding. */
interface ScreenTopologyGuard {
  subscribe: () => void;
  confirmInitialBinding(): void;
}

function secureCaptureSelection(
  input: StreamCaptureStart,
  target: CaptureTarget,
): { secureDesktop?: SecureDesktopSelection } {
  if (
    input.allowSecureDesktop !== true ||
    !target.rawSourceId.startsWith("screen:") ||
    !target.screenBounds ||
    target.displayId === undefined
  )
    return {};
  return {
    secureDesktop: {
      sessionId: input.sessionId,
      control: input.grant === "control",
      screenBounds: target.screenBounds,
      maxFrameRate: input.maxFrameRate,
      maxWidth: input.maxWidth,
      maxHeight: input.maxHeight,
    },
  };
}

/** Asks the page for a direct input channel. The returned call starts listening to it. */
function prepareDirectInput(captureWindow: CaptureWindowHandle, input: StreamCaptureStart) {
  const wanted = input.directInput === true && input.grant === "control";
  captureWindow.setDirectInput?.(wanted);
  return (): (() => void) => {
    const off = wanted && input.onInput ? captureWindow.onInput?.(input.onInput) : undefined;
    // Elevated messages ride the same channel and the same `wanted` gate.
    const offElevated =
      wanted && input.onElevated ? captureWindow.onElevated?.(input.onElevated) : undefined;
    // Gamepad messages ride the same channel and the same `wanted` gate.
    const offGamepad =
      wanted && input.onGamepad ? captureWindow.onGamepad?.(input.onGamepad) : undefined;
    return () => {
      off?.();
      offElevated?.();
      offGamepad?.();
    };
  };
}

export class WindowCapturePipeline implements StreamCapturePipeline {
  constructor(private readonly options: WindowCapturePipelineOptions) {}

  supportsLiveBitrate(sourceId: string): boolean {
    const target = this.options.resolveSource(sourceId);
    if (this.options.windows.liveBitrateUpdate !== true || !target) return false;
    // A consented portal screen reuses the same sender-ceiling path, but only while
    // its lease is still the live one; a stale lease never changes a sender.
    if (target.portalLeaseId !== undefined)
      return this.options.authorizePortalLease?.(target.portalLeaseId) === true;
    return target.rawSourceId.startsWith("screen:");
  }

  async start(input: StreamCaptureStart): Promise<StreamCaptureHandle> {
    const target = this.options.resolveSource(input.sourceId);
    if (target === null) throw new Error("STREAM_SIBLING_DENIED");
    if (
      target.portalLeaseId !== undefined &&
      !this.options.authorizePortalLease?.(target.portalLeaseId)
    )
      throw new Error("STREAM_UNAVAILABLE");
    const captureWindow = await this.options.windows.create({
      systemAudio: input.systemAudio === true,
      ...secureCaptureSelection(input, target),
    });
    let ended = false;
    const held = createHeldInputLedger(this.options.input, input.sessionId);
    /**
     * `true` until the peer connection reports `connected`, and `false` after
     * `disconnected`. Absent `onPeerState` leaves it `true`, which is the
     * behavior a host without the seam has always had.
     */
    let peerConnected = true;
    /**
     * True while the screen's exact geometry is unconfirmed. Input is denied
     * rather than injected through a stale mapping.
     */
    let suspended = false;
    let offSignal: () => void = () => {};
    let offPeer: () => void = () => {};
    let offTopology: () => void = () => {};
    let offInput: () => void = () => {};
    let captureWindowClosed = false;
    const endNativeSession = () => {
      this.options.input.endSession?.(input.sessionId);
      this.options.windowSizes?.endSession(input.sessionId);
    };
    /** Single disposal path: listeners, held input, native binding, window. */
    const dispose = () => {
      offSignal();
      offPeer();
      offTopology();
      offInput();
      offInput = () => {};
      offSignal = () => {};
      offPeer = () => {};
      offTopology = () => {};
      held.release();
      endNativeSession();
      if (!captureWindowClosed) {
        captureWindowClosed = true;
        captureWindow.close();
      }
    };
    const endOnce = (reason: StreamCaptureEndReason) => {
      if (ended) return;
      ended = true;
      dispose();
      input.onEnded(reason);
    };
    /** True while this session may inject input through its bound mapping. */
    const inputAllowed = () => !ended && peerConnected && !suspended;
    /**
     * Only a whole-desktop screen is governed by display topology. A saved app
     * window keeps its existing bound-HWND path and is never suspended here,
     * because its mapping does not depend on the display layout.
     */
    const topologyGuard =
      this.options.screenTopology &&
      input.grant === "control" &&
      target.rawSourceId.startsWith("screen:")
        ? this.createScreenTopologyGuard({
            topology: this.options.screenTopology,
            sessionId: input.sessionId,
            sourceId: input.sourceId,
            selected: target,
            releaseHeldInput: held.release,
            unbind: () => this.options.input.endSession?.(input.sessionId),
            isEnded: () => ended,
            onSuspend: () => {
              suspended = true;
            },
            onResume: () => {
              suspended = false;
            },
          })
        : null;
    // Subscribing before any await means a topology event during capture
    // start-up is observed, not missed between readiness and input binding.
    if (topologyGuard) offTopology = topologyGuard.subscribe;
    try {
      captureWindow.selectSource(
        target.rawSourceId,
        target.displayId,
        input.grant === "view",
        input.allowLockedDesktop === true,
      );
      captureWindow.setLimits(clampedLimits(input));
      captureWindow.setIceServers(input.iceServers ?? []);
      const listenForDirectInput = prepareDirectInput(captureWindow, input);
      await captureWindow.load();
      offSignal = captureWindow.onSignal((signal) => input.onSignal(signal));
      await this.waitUntilReady(captureWindow);
      if (input.grant !== "view") {
        const ready = await this.options.input.startSession?.(
          input.sessionId,
          initialBinding(
            target,
            () => endOnce("capture-error"),
            (value) => {
              if (!ended) captureWindow.setInputProtected?.(value);
            },
          ),
        );
        if (ready === false) throw new Error("STREAM_INPUT_DENIED");
      }
      if (input.grant === "control" && target.rawSourceId.startsWith("window:"))
        this.options.windowSizes?.bind(input.sessionId, target.rawSourceId);
      offInput = listenForDirectInput();
      captureWindow.on("capture.ended", () => endOnce("source-ended"));
      offPeer = this.subscribePeerState(captureWindow, held, {
        isEnded: () => ended,
        setConnected: (value) => {
          peerConnected = value;
        },
        onFailed: () => endOnce("capture-error"),
        // A peer that stopped carrying media ends any elevated session on it.
        onLost: () => input.onElevatedEnd?.(),
      });
      // A topology event may have landed while readiness and the initial
      // binding were still pending, so re-check the resolved target against the
      // mapping this session actually bound before accepting any input.
      topologyGuard?.confirmInitialBinding();
    } catch (error) {
      ended = true;
      dispose();
      throw error;
    }
    return {
      updateBitrate: async (maxBitrateKbps) => {
        if (ended || suspended) return { status: "denied", code: "STREAM_REVOKED" };
        if (
          target.portalLeaseId !== undefined &&
          !this.options.authorizePortalLease?.(target.portalLeaseId)
        )
          return { status: "denied", code: "STREAM_REVOKED" };
        if (!this.supportsLiveBitrate(input.sourceId) || !captureWindow.updateBitrate)
          return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unsupported" };
        const fresh = this.options.resolveSource(input.sourceId);
        if (
          !fresh ||
          fresh.rawSourceId !== target.rawSourceId ||
          fresh.displayId !== target.displayId
        )
          return { status: "denied", code: "STREAM_REVOKED" };
        const result = await captureWindow.updateBitrate(maxBitrateKbps);
        const latest = this.options.resolveSource(input.sourceId);
        return ended ||
          suspended ||
          !latest ||
          latest.rawSourceId !== target.rawSourceId ||
          latest.displayId !== target.displayId
          ? { status: "denied", code: "STREAM_REVOKED" }
          : result;
      },
      resize: (size) => {
        if (ended) return Promise.resolve({ status: "denied", code: "STREAM_REVOKED" });
        if (input.grant !== "control")
          return Promise.resolve({ status: "denied", code: "STREAM_INPUT_DENIED" });
        if (!target.rawSourceId.startsWith("window:") || !this.options.windowSizes)
          return Promise.resolve({ status: "denied", code: "STREAM_RESIZE_UNSUPPORTED" });
        return this.options.windowSizes.resize(input.sessionId, size);
      },
      applyInput: (event) => {
        if (ended) return { status: "denied", code: "STREAM_REVOKED" };
        // Never inject through a mapping that is unconfirmed, withdrawn, or
        // belongs to a peer that is not carrying media.
        if (!inputAllowed()) return { status: "denied", code: "STREAM_UNAVAILABLE" };
        const result = this.options.input.applyInput(input.sessionId, event);
        if (result.status === "accepted") held.track(event);
        return result;
      },
      signal: (signal) => {
        if (ended) return false;
        captureWindow.sendSignal(signal);
        return true;
      },
      releaseInput: () => {
        if (!ended) held.release();
      },
      sendElevated: (text) => {
        if (!ended) captureWindow.sendElevated?.(text);
      },
      sendGamepad: (text) => {
        if (!ended) captureWindow.sendGamepad?.(text);
      },
      stop: async () => {
        if (ended) return;
        ended = true;
        dispose();
      },
    };
  }

  /**
   * Subscribes to the capture page's peer connection state.
   *
   * Returns a no-op unsubscribe when the factory omits the seam, so a legacy
   * factory keeps its existing behavior and a later dispose stays safe.
   */
  private subscribePeerState(
    captureWindow: CaptureWindowHandle,
    held: HeldInputLedger,
    control: {
      isEnded(): boolean;
      setConnected(value: boolean): void;
      onFailed(): void;
      onLost(): void;
    },
  ): () => void {
    const off = captureWindow.onPeerState?.((state) => {
      if (control.isEnded()) return;
      switch (peerStateAction(state)) {
        case "connected":
          control.setConnected(true);
          return;
        case "disconnected":
          // Injected input for a peer that stopped carrying media would act on
          // a host the viewer cannot see. Release now, refuse until the same
          // peer reports connected again.
          control.setConnected(false);
          held.release();
          control.onLost();
          return;
        case "failed":
          control.onFailed();
          return;
        default:
          // "new", "connecting" and any unrecognized value leave the current
          // decision in place; they never widen or narrow authorization.
          return;
      }
    });
    return off ?? (() => {});
  }

  /**
   * Screen-topology guard for one session.
   *
   * The notification that precedes an enumeration arrives while the target is
   * still unconfirmed, so every event denies and unbinds first. Only a fresh
   * exact target with the same display identity, capture source and finite
   * positive geometry resumes, and only by rebinding the same session. A
   * routine refresh, or a neighboring display that moved, leaves this session's
   * confirmed mapping untouched: no release, no rebind.
   *
   * Native binds are serialized and generation-fenced, so a bind that resolves
   * late can neither resume input nor leave the host bound to geometry a newer
   * event already replaced.
   */
  private createScreenTopologyGuard(deps: ScreenTopologyGuardDeps): ScreenTopologyGuard {
    /** Monotonic notification counter; a stale rebind may never resume. */
    let generation = 0;
    let bound = false;
    /** The last mapping this session bound input against, once confirmed. */
    let confirmed: ConfirmedMapping | null = null;
    let chain: Promise<void> = Promise.resolve();
    /** Releases held input, drops the native binding, and refuses input. */
    const deny = () => {
      deps.releaseHeldInput();
      deps.unbind();
      bound = false;
      confirmed = null;
      deps.onSuspend();
    };
    const rebind = async (fresh: ConfirmedMapping, current: number): Promise<void> => {
      // Re-check before mutating anything: a newer notification may own this.
      if (deps.isEnded() || current !== generation) return;
      const settle = (result: void | boolean) => {
        if (deps.isEnded() || current !== generation) return;
        if (result === false) {
          deny();
          return;
        }
        confirmed = fresh;
        deps.onResume();
      };
      const ready = this.options.input.startSession?.(deps.sessionId, {
        rawSourceId: fresh.rawSourceId,
        screenBounds: fresh.screenBounds,
        onUnavailable: () => {
          if (!deps.isEnded()) deny();
        },
      });
      bound = true;
      try {
        settle(await ready);
      } catch {
        settle(false);
      }
    };
    const onChange = () => {
      if (deps.isEnded()) return;
      const current = ++generation;
      const fresh = confirmedMapping(deps.topology.resolveTarget(deps.sourceId));
      // Uncertain, removed, another screen, or another capture source: never
      // substitute a surface the still-running capture is not showing.
      if (fresh === null || !sameSelectedScreen(deps.selected, fresh)) {
        deny();
        return;
      }
      // Same display, same source, same finite geometry: this session's mapping
      // is unaffected, so held input and the native binding stay as they are.
      if (bound && confirmed !== null && sameMapping(confirmed, fresh)) {
        deps.onResume();
        return;
      }
      // Held keys and buttons go up before the native binding is replaced, so
      // nothing stays pressed against geometry that no longer exists.
      deny();
      // Queue behind any in-flight binding so two native binds never overlap.
      chain = chain.then(() => rebind(fresh, current));
    };
    return {
      subscribe: deps.topology.onDesktopTopologyChange(onChange) ?? (() => {}),
      confirmInitialBinding: () => {
        bound = true;
        confirmed = confirmedMapping(deps.selected);
        onChange();
      },
    };
  }

  private waitUntilReady(captureWindow: CaptureWindowHandle): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const unbind: Array<() => void> = [];
      const timer = setTimeout(() => {
        settle();
        reject(new Error("STREAM_UNAVAILABLE"));
      }, this.options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS);
      timer.unref?.();
      const settle = () => {
        clearTimeout(timer);
        for (const off of unbind) off();
      };
      unbind.push(
        captureWindow.on("capture.ready", () => {
          settle();
          resolve();
        }),
      );
      unbind.push(
        captureWindow.on("capture.failed", () => {
          settle();
          reject(new Error("STREAM_UNAVAILABLE"));
        }),
      );
    });
  }
}

/** Denies input until the Windows/macOS/Linux injection helper exists. */
export function unavailableInputSink(): CaptureInputSink {
  return {
    applyInput: () => ({ status: "denied", code: "STREAM_UNAVAILABLE" }),
  };
}
