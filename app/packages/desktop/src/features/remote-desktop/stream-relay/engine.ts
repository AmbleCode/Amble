import {
  createDirectInputGate,
  type DirectInputGate,
  type DirectInputLease,
} from "./direct-input.js";
import {
  isValidNativeClipboardRequest,
  isValidNativeClipboardText,
  NativeSnapshotResultSchema,
  type NativeClipboardExtras,
  type NativeClipboardResult,
  type NativeSnapshotResult,
  type NativeAgentInputResult,
} from "@getpaseo/protocol/whole-desktop";
import {
  decodeNativeClipboardBase64,
  inspectNativeClipboardPng,
  isValidNativeClipboardPng,
} from "@getpaseo/protocol/native-clipboard-image";
import type { NativeClipboardSyncRead } from "./native-clipboard.js";
import { randomBytes } from "node:crypto";
import {
  hostSupportsPointerMode,
  isPointerMotionEvent,
  normalizeStreamText,
  pointerModeOfEvent,
  POINTER_MOTION_MAX_EVENTS_PER_SECOND,
  StreamBitrateKbpsSchema,
  type StreamBitrateResult,
} from "@getpaseo/protocol/remote-desktop";
import type {
  StreamDenialCode,
  StreamEncoder,
  StreamEngineHost,
  StreamHostCapabilities,
  StreamIceServer,
  StreamInputEvent,
  StreamInputOutcome,
  StreamOpenOptions,
  StreamOpenOutcome,
  StreamSessionDescriptor,
  StreamSignal,
  StreamSource,
  StreamWindowSizeRequest,
  StreamWindowSizeResult,
  StreamVideoPreference,
} from "@getpaseo/protocol/remote-desktop";
import { StreamWindowSizeRequestSchema } from "@getpaseo/protocol/remote-desktop";
import {
  encodeElevatedMessage,
  type ElevatedViewerMessage,
} from "@getpaseo/protocol/desktop-elevated-channel";
import type { ElevatedHostLink } from "../elevated-input/channel-bridge.js";
import type { GamepadViewerMessage } from "@getpaseo/protocol/desktop-gamepad-channel";
import type { GamepadHostLink } from "../gamepad/host-link.js";

/**
 * Amble-native host engine (Phase B, primary path). Lives in the Electron main
 * process, where `desktopCapturer`, WebCodecs and the OS input path are
 * available; the daemon's control plane talks to it through a host adapter.
 *
 * The engine owns session policy only: pairing, per-source admission, encoder
 * negotiation, view/control enforcement, device/session teardown. Capture,
 * encode and input travel through an injected `StreamCapturePipeline`, so the
 * policy half is testable without Electron and the media half stays
 * replaceable.
 *
 * Owner decision 2026-09-20: Electron `desktopCapturer` + WebCodecs is the
 * host pipeline.
 */

export interface StreamCaptureStart {
  sessionId: string;
  /** Opaque source id; the pipeline resolves it through the source directory. */
  sourceId: string;
  encoder: StreamEncoder;
  grant?: "view" | "control";
  systemAudio?: boolean;
  allowLockedDesktop?: boolean;
  allowSecureDesktop?: boolean;
  maxWidth?: number;
  maxHeight?: number;
  maxBitrateKbps?: number;
  maxFrameRate?: number;
  videoPreference?: StreamVideoPreference;
  /** Host-configured STUN/TURN servers for the capture page's peer. */
  iceServers?: StreamIceServer[];
  /** Fires when capture ends on its own (source closed, encoder crash). */
  onEnded: (reason: StreamCaptureEndReason) => void;
  /** Fires for every WebRTC signal the capture produces (offer, candidates). */
  onSignal: (signal: StreamSignal) => void;
  /** Open a direct input channel to this viewer. Events arrive at `onInput`. */
  directInput?: boolean;
  onInput?: (event: StreamInputEvent) => void;
  /** Elevated-input messages from the same channel (COMPAT(elevatedChannel)). */
  onElevated?: (message: ElevatedViewerMessage) => void;
  /** The peer carrying the channel stopped; an elevated session on it must end. */
  onElevatedEnd?: () => void;
  /** Gamepad messages from the same channel (COMPAT(gamepadChannel)). */
  onGamepad?: (message: GamepadViewerMessage) => void;
}

export type StreamCaptureEndReason = "source-ended" | "capture-error";

/** Includes host-initiated teardown, which the daemon must retire too. */
export type StreamSessionRetireReason = StreamCaptureEndReason | "stopped";

export interface StreamCaptureHandle {
  updateBitrate?(maxBitrateKbps: number | null): Promise<StreamBitrateResult>;
  applyInput(event: StreamInputEvent): StreamInputOutcome;
  resize?(size: StreamWindowSizeRequest): Promise<StreamWindowSizeResult>;
  /** Forwards one viewer signal into the capture. False once capture ended. */
  signal(signal: StreamSignal): boolean;
  /** Lifts every key and button the session holds down. */
  releaseInput?(): void;
  /** One elevated-input message for the viewer on the direct input channel. */
  sendElevated?(text: string): void;
  /** One gamepad message for the viewer on the direct input channel. */
  sendGamepad?(text: string): void;
  stop(): Promise<void>;
}

export interface StreamCapturePipeline {
  supportsLiveBitrate?(sourceId: string): boolean;
  start(input: StreamCaptureStart): Promise<StreamCaptureHandle>;
}

/** Matches the protocol's `maxBitrateKbps` ceiling; the host never exceeds it. */
const MAX_SESSION_BITRATE_KBPS = 200_000;

export interface DesktopStreamEngineOptions {
  nowMs?: () => number;
  /** Resolves opaque ids and lists them without exposing raw host handles. */
  directory: {
    list(): StreamSource[];
    has(sourceId: string): boolean;
  };
  capabilities: StreamHostCapabilities;
  /** A source-bound input mapper may override host-wide pointer coordinates. */
  pointerSpaceForSource?: (sourceId: string) => "screen" | "normalized" | undefined;
  /**
   * Elevated input messages from a viewer's direct channel (COMPAT(elevatedChannel)).
   * Absent means elevated input is not offered: an open request is answered
   * `unavailable` and ordinary input is untouched.
   */
  elevated?: ElevatedHostLink;
  /**
   * Gamepad messages from a viewer's direct channel (COMPAT(gamepadChannel)).
   * Absent means gamepads are not offered: the messages are dropped unanswered.
   */
  gamepad?: GamepadHostLink;
  /** Final local OS lock check before any input reaches a capture handle. */
  inputAllowed?: (sourceId: string, allowLockedDesktop: boolean) => boolean;
  /**
   * True while sealed elevated frames may pass although ordinary input may not: a locked
   * Windows computer whose owner allowed it. The elevated service decides the rest.
   */
  lockScreenAllowed?: (sourceId: string, allowLockedDesktop: boolean) => boolean;
  /** While true, only `lockScreenAllowed` lets an elevated frame pass. */
  hostLocked?: () => boolean;
  resizeAllowed?: () => boolean;
  bitrateAllowed?: (sourceId: string, allowLockedDesktop: boolean) => boolean;
  clipboard?: {
    readText(): string | Promise<string>;
    writeText(text: string): void | Promise<void>;
    /** COMPAT(nativeClipboardSync): present only on adapters that detect concealed items and carry PNG. */
    readSync?(images: boolean): Promise<NativeClipboardSyncRead>;
    writePng?(png: Uint8Array): void | Promise<void>;
  };
  clipboardAllowed?: (sourceId: string, operation: "read" | "write") => boolean;
  /** One still frame of a listed screen for an Owner-approved agent session (ADR-0158). */
  stills?: {
    capture(input: {
      sourceId: string;
      maxWidth: number;
      maxHeight: number;
      quality: number;
    }): Promise<NativeSnapshotResult>;
  };
  /** Keys and pointer for an agent that controls a listed screen (ADR-0165). */
  agentInput?: {
    apply(sourceId: string, events: readonly StreamInputEvent[]): Promise<NativeAgentInputResult>;
  };
  /** Final local lock and permission check before a still is taken. False reports "locked". */
  stillAllowed?: (sourceId: string) => boolean;
  pipeline: StreamCapturePipeline;
  /** COMPAT(streamIce): added 2026-09-21; published with each opened session. */
  iceServers?: readonly StreamIceServer[];
  /**
   * Fires when a session retires outside a daemon stop: the capture ended on
   * its own, the start failed after the open response was already answered, or
   * the host is closing. The host composition maps the local id back to the
   * daemon session so the viewer's next lease check fails closed.
   */
  onSessionRetired?: (sessionId: string, reason: StreamSessionRetireReason) => void;
  /**
   * Fires for every WebRTC signal the capture produces; the host composition
   * maps the local id back to the daemon session and relays it to the viewer.
   */
  onSessionSignal?: (sessionId: string, signal: StreamSignal) => void;
}

interface EngineSession {
  readonly liveBitrateUpdate: boolean;
  readonly allowLockedDesktop: boolean;
  bitrateBusy?: boolean;
  readonly textInput: boolean;
  readonly nativeClipboard: boolean;
  clipboardBusy?: boolean;
  textBudget?: { startedAtMs: number; count: number; units: number };
  /** One-second window of pointer motion events (relative, pen hover and move, touch move). */
  motionBudget?: { startedAtMs: number; count: number };
  readonly sessionId: string;
  readonly deviceId: string;
  readonly principalId?: string;
  readonly sourceId: string;
  readonly grant: "view" | "control";
  readonly windowResize: boolean;
  readonly encoder: StreamEncoder;
  readonly softwareFallback: boolean;
  /** Opaque join token minted host-side. Never a credential; never a path. */
  readonly transport: string;
  readonly iceServers?: StreamIceServer[];
  handle: StreamCaptureHandle | null;
  pendingSignals: StreamSignal[];
  closing: boolean;
  /** Present only when this session's input arrives over the media peer. */
  readonly directInput?: DirectInputGate;
}

export class DesktopStreamEngine implements StreamEngineHost {
  private readonly sessions = new Map<string, EngineSession>();
  private readonly revokedDevices = new Set<string>();
  private nextSession = 1;
  private closed = false;
  private measuredEncoder: "hardware" | "software" | undefined;

  constructor(private readonly options: DesktopStreamEngineOptions) {}

  /**
   * Records what Chromium reported for a running stream's encoder. It appears in
   * the capabilities from the next registration on and never alters `encoders`,
   * the list a viewer may request.
   */
  noteMeasuredEncoder(kind: "hardware" | "software"): void {
    this.measuredEncoder = kind;
  }

  /**
   * Host-side per-session caps: a viewer can ask for less than the advertised
   * maximum, never more, and the protocol's own bound is the ceiling when the
   * host advertises none. The capture page receives the clamped values.
   */
  private clampSessionLimits(options: StreamOpenOptions): {
    maxWidth?: number;
    maxHeight?: number;
    maxBitrateKbps?: number;
    maxFrameRate?: number;
    videoPreference?: StreamVideoPreference;
  } {
    const limits: {
      maxWidth?: number;
      maxHeight?: number;
      maxBitrateKbps?: number;
      maxFrameRate?: number;
      videoPreference?: StreamVideoPreference;
    } = {};
    const maxWidth = clampLimit(options.maxWidth, this.options.capabilities.maxWidth);
    const maxHeight = clampLimit(options.maxHeight, this.options.capabilities.maxHeight);
    const maxBitrateKbps = clampLimit(options.maxBitrateKbps, MAX_SESSION_BITRATE_KBPS);
    const videoPreference =
      options.videoPreference &&
      this.options.capabilities.videoPreferences?.includes(options.videoPreference)
        ? options.videoPreference
        : undefined;
    const maxFrameRate = clampLimit(
      options.maxFrameRate ?? (videoPreference === "motion" ? 60 : undefined),
      this.options.capabilities.maxFrameRate ?? 120,
    );
    if (maxWidth !== undefined) limits.maxWidth = maxWidth;
    if (maxHeight !== undefined) limits.maxHeight = maxHeight;
    if (maxBitrateKbps !== undefined) limits.maxBitrateKbps = maxBitrateKbps;
    if (maxFrameRate !== undefined) limits.maxFrameRate = maxFrameRate;
    if (videoPreference) limits.videoPreference = videoPreference;
    return limits;
  }

  listSources(): StreamSource[] {
    return this.options.directory.list().map(copySource);
  }

  /**
   * A still frame of one listed screen. It opens no capture session. The daemon has already enforced the
   * Owner approval, plan, rate and size; this makes the final local checks and allows one capture at a time.
   */
  async snapshot(input: {
    sourceId: string;
    authorized: boolean;
    maxWidth: number;
    maxHeight: number;
    quality: number;
  }): Promise<NativeSnapshotResult> {
    if (input.authorized !== true) return denied("STREAM_ACCESS_DENIED");
    if (!this.options.stills) return denied("STREAM_UNAVAILABLE");
    if (!this.options.directory.has(input.sourceId))
      return { status: "unavailable", reason: "no-source" };
    if (this.options.stillAllowed?.(input.sourceId) === false) {
      return { status: "unavailable", reason: "locked" };
    }
    if (this.stillBusy) return denied("STREAM_UNAVAILABLE");
    this.stillBusy = true;
    try {
      const capabilities = this.options.capabilities;
      const result = await this.options.stills.capture({
        sourceId: input.sourceId,
        maxWidth: Math.min(input.maxWidth, capabilities.maxWidth ?? input.maxWidth),
        maxHeight: Math.min(input.maxHeight, capabilities.maxHeight ?? input.maxHeight),
        quality: input.quality,
      });
      // The screen may have been removed while the frame was captured; never deliver that frame.
      if (!this.options.directory.has(input.sourceId)) return denied("STREAM_REVOKED");
      const parsed = NativeSnapshotResultSchema.safeParse(result);
      return parsed.success ? parsed.data : { status: "unavailable", reason: "failed" };
    } catch {
      return { status: "unavailable", reason: "failed" };
    } finally {
      this.stillBusy = false;
    }
  }

  private stillBusy = false;

  /** One whole agent action. The daemon has already checked the switch, the session and the caller. */
  async agentInput(input: {
    sourceId: string;
    authorized: boolean;
    events: readonly StreamInputEvent[];
  }): Promise<NativeAgentInputResult> {
    if (input.authorized !== true || !this.options.agentInput || this.closed)
      return { status: "unavailable", reason: "unsupported" };
    if (!this.options.directory.has(input.sourceId))
      return { status: "unavailable", reason: "no-source" };
    try {
      return await this.options.agentInput.apply(input.sourceId, input.events);
    } catch {
      return { status: "unavailable", reason: "failed" };
    }
  }

  getCapabilities(): StreamHostCapabilities {
    return {
      ...this.options.capabilities,
      ...(this.options.stills ? { nativeSnapshot: true } : {}),
      ...(this.options.agentInput ? { nativeAgentInput: true } : {}),
      encoders: [...this.options.capabilities.encoders],
      ...(this.options.capabilities.pointerModes
        ? { pointerModes: [...this.options.capabilities.pointerModes] }
        : {}),
      ...(this.measuredEncoder ? { measuredEncoder: this.measuredEncoder } : {}),
      ...(this.options.capabilities.videoPreferences
        ? { videoPreferences: [...this.options.capabilities.videoPreferences] }
        : {}),
    };
  }

  openSession(
    options: StreamOpenOptions & {
      iceServers?: StreamIceServer[];
      allowLockedDesktop?: boolean;
      allowSecureDesktop?: boolean;
    },
  ): StreamOpenOutcome {
    if (this.closed) return denied("STREAM_UNAVAILABLE");
    if (!options.paired) return denied("STREAM_PAIRING_REQUIRED");
    if (this.revokedDevices.has(options.deviceId)) return denied("STREAM_REVOKED");
    if (!this.options.directory.has(options.sourceId)) return denied("STREAM_SIBLING_DENIED");
    const encoder = options.requestedEncoder ?? this.options.capabilities.encoders[0];
    if (encoder === undefined || !this.options.capabilities.encoders.includes(encoder))
      return denied("STREAM_ENCODER_UNSUPPORTED");

    const sessionId = `desktop-${this.nextSession++}`;
    const session: EngineSession = {
      ...this.directInputGate(sessionId, options),
      liveBitrateUpdate:
        this.options.capabilities.liveBitrateUpdate === true &&
        this.options.pipeline.supportsLiveBitrate?.(options.sourceId) === true,
      allowLockedDesktop: options.allowLockedDesktop === true,
      nativeClipboard: this.options.capabilities.nativeClipboard === true,
      textInput: options.grant === "control" && this.options.capabilities.textInput === true,
      sessionId,
      deviceId: options.deviceId,
      ...(options.principalId ? { principalId: options.principalId } : {}),
      sourceId: options.sourceId,
      grant: options.grant,
      windowResize:
        options.grant === "control" &&
        this.options.directory
          .list()
          .some((source) => source.sourceId === options.sourceId && source.windowResize === true),
      encoder,
      softwareFallback:
        encoder === "software" && this.options.capabilities.encoders[0] !== "software",
      transport: randomBytes(24).toString("base64url"),
      ...(options.iceServers?.length ? { iceServers: options.iceServers.map(copyIceServer) } : {}),
      handle: null,
      pendingSignals: [],
      closing: false,
    };
    this.sessions.set(session.sessionId, session);
    void this.startCapture(session, options);
    return { status: "opened", session: this.publicSession(session) };
  }

  closeSession(sessionId: string): void {
    this.stopSession(sessionId);
  }

  /** The daemon's latest answer about this session's authority for direct input. */
  setInputLease(sessionId: string, lease: DirectInputLease): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing || this.revokedDevices.has(session.deviceId)) return;
    session.directInput?.lease(lease);
    // The daemon withdrew control: no elevated frame outlives it.
    if (lease.ttlMs <= 0) {
      this.options.elevated?.end(sessionId);
      this.options.gamepad?.end(sessionId);
    }
  }

  /**
   * True only for a live control session whose direct channel the daemon has
   * confirmed within its lease and that this host would still let type. The
   * elevated relay asks this before it opens and for every frame, so a view
   * session, an ended or revoked session, or a stalled daemon reaches nothing.
   */
  elevatedAuthorized(sessionId: string): boolean {
    const session = this.liveControlSession(sessionId);
    if (!session) return false;
    if (this.options.hostLocked?.() === true)
      return (
        this.options.lockScreenAllowed?.(session.sourceId, session.allowLockedDesktop) === true
      );
    return this.options.inputAllowed?.(session.sourceId, session.allowLockedDesktop) !== false;
  }

  private liveControlSession(sessionId: string) {
    const session = this.sessions.get(sessionId);
    if (
      !session ||
      session.closing ||
      this.closed ||
      session.grant !== "control" ||
      this.revokedDevices.has(session.deviceId) ||
      session.directInput?.leased() !== true
    )
      return null;
    return session;
  }

  /** Live control that may type now, asked for every gamepad state. Never on a Windows lock. */
  gamepadAuthorized(sessionId: string): boolean {
    const session = this.liveControlSession(sessionId);
    if (!session) return false;
    return this.options.inputAllowed?.(session.sourceId, session.allowLockedDesktop) !== false;
  }

  private handleGamepad(session: EngineSession, message: GamepadViewerMessage): void {
    this.options.gamepad?.message(session.sessionId, message, (text) =>
      session.handle?.sendGamepad?.(text),
    );
  }

  private handleElevated(session: EngineSession, message: ElevatedViewerMessage): void {
    const send = (text: string) => session.handle?.sendElevated?.(text);
    const link = this.options.elevated;
    if (link) {
      link.message(session.sessionId, message, send);
      return;
    }
    // Nothing to offer: answer the one question a new viewer asks, ignore the rest.
    if (message.type === "elevated-open")
      send(encodeElevatedMessage({ type: "elevated-open-result", status: "unavailable" }));
  }

  private directInputGate(
    sessionId: string,
    options: StreamOpenOptions,
  ): { directInput?: DirectInputGate } {
    if (
      options.directInput !== true ||
      options.grant !== "control" ||
      this.options.capabilities.directInput !== true
    )
      return {};
    return {
      directInput: createDirectInputGate({
        ...(this.options.nowMs ? { nowMs: this.options.nowMs } : {}),
        // The relayed path's checks all run again here: grant, revocation, local lock.
        apply: (event, allowLockedDesktop) =>
          void this.sendInput(sessionId, event, allowLockedDesktop),
        release: () => this.sessions.get(sessionId)?.handle?.releaseInput?.(),
      }),
    };
  }

  /** Retire only viewers of a removed host-owned source. Physical screens remain live. */
  async closeSourceSessions(sourceId: string): Promise<void> {
    await Promise.all(
      [...this.sessions.values()]
        .filter((session) => session.sourceId === sourceId)
        .map((session) => this.releaseSession(session)),
    );
  }

  revokeDevice(deviceId: string): void {
    this.revokedDevices.add(deviceId);
    for (const session of Array.from(this.sessions.values())) {
      if (session.deviceId === deviceId) this.stopSession(session.sessionId);
    }
  }

  /** The pairing was removed on this computer: drop its lock screen grant. */
  forgetDevice(deviceId: string): void {
    this.options.elevated?.forget?.(deviceId);
  }

  revokeSession(sessionId: string): void {
    this.stopSession(sessionId);
  }

  getSession(sessionId: string): StreamSessionDescriptor | null {
    const session = this.sessions.get(sessionId);
    return session ? this.publicSession(session) : null;
  }

  sessionOwner(sessionId: string): string | null {
    const session = this.sessions.get(sessionId);
    return session ? (session.principalId ?? session.deviceId) : null;
  }

  sendInput(
    sessionId: string,
    event: StreamInputEvent,
    allowLockedDesktop = false,
  ): StreamInputOutcome {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing || this.revokedDevices.has(session.deviceId))
      return denied("STREAM_REVOKED");
    if (session.grant !== "control") return denied("STREAM_INPUT_DENIED");
    if (this.options.inputAllowed?.(session.sourceId, allowLockedDesktop) === false)
      return denied("STREAM_INPUT_DENIED");
    if (!session.handle) return denied("STREAM_UNAVAILABLE");
    if (event.kind === "text") {
      if (!session.textInput) return denied("STREAM_INPUT_DENIED");
      const text = normalizeStreamText(event.text);
      if (text === null) return denied("STREAM_INPUT_DENIED");
      const now = (this.options.nowMs ?? Date.now)();
      if (!Number.isFinite(now)) return denied("STREAM_UNAVAILABLE");
      const previous = session.textBudget;
      const budget =
        previous && now >= previous.startedAtMs && now - previous.startedAtMs < 1000
          ? previous
          : { startedAtMs: now, count: 0, units: 0 };
      if (budget.count >= 10 || budget.units + text.length > 2560)
        return denied("STREAM_INPUT_DENIED");
      budget.count += 1;
      budget.units += text.length;
      session.textBudget = budget;
      return session.handle.applyInput({ kind: "text", text });
    }
    if (!this.pointerModeAllowed(session, event)) return denied("STREAM_INPUT_DENIED");
    return session.handle.applyInput(event);
  }

  /**
   * COMPAT(pointerModes): only a mode this host advertised is ever injected, so a viewer that
   * guessed, or an old viewer on a new route, cannot reach an injection path the host withheld.
   */
  private pointerModeAllowed(session: EngineSession, event: StreamInputEvent): boolean {
    const mode = pointerModeOfEvent(event);
    if (mode === null) return true;
    if (!hostSupportsPointerMode(this.options.capabilities.pointerModes, mode)) return false;
    return !isPointerMotionEvent(event) || this.takeMotionBudget(session);
  }

  /** Counts one motion event against this session's one-second window. Presses and lifts never call it. */
  private takeMotionBudget(session: EngineSession): boolean {
    const now = (this.options.nowMs ?? Date.now)();
    if (!Number.isFinite(now)) return false;
    const previous = session.motionBudget;
    const budget =
      previous && now >= previous.startedAtMs && now - previous.startedAtMs < 1000
        ? previous
        : { startedAtMs: now, count: 0 };
    session.motionBudget = budget;
    if (budget.count >= POINTER_MOTION_MAX_EVENTS_PER_SECOND) return false;
    budget.count += 1;
    return true;
  }

  private clipboardRequestDenial(
    session: EngineSession,
    operation: "read" | "write",
    authorized: boolean,
    text?: string,
    extras?: NativeClipboardExtras,
  ): StreamDenialCode | undefined {
    if (authorized !== true) return "STREAM_ACCESS_DENIED";
    if (operation !== "read" && operation !== "write") return "STREAM_INPUT_DENIED";
    if ((operation === "write" || extras?.sync === true) && session.grant !== "control")
      return "STREAM_INPUT_DENIED";
    if (!isValidNativeClipboardRequest(operation, text, extras)) return "STREAM_INPUT_DENIED";
    if (
      (extras?.png !== undefined || extras?.sync === true) &&
      (this.options.capabilities.nativeClipboardSync !== true ||
        !this.options.clipboard?.readSync ||
        !this.options.clipboard.writePng)
    )
      return "STREAM_UNAVAILABLE";
    return undefined;
  }

  /** Only content that passes the same text and PNG checks as a write leaves the host. */
  private syncReadResult(read: NativeClipboardSyncRead, images: boolean): NativeClipboardResult {
    if (read.kind === "concealed") return { status: "concealed" };
    if (read.kind === "text" && isValidNativeClipboardText(read.text) && read.text !== "")
      return { status: "read", text: read.text };
    if (read.kind === "png" && images && isValidNativeClipboardPng(read.base64))
      return { status: "image", format: "png", base64: read.base64 };
    return { status: "empty" };
  }

  private async performClipboard(
    operation: "read" | "write",
    text: string | undefined,
    extras: NativeClipboardExtras | undefined,
  ): Promise<NativeClipboardResult> {
    const adapter = this.options.clipboard!;
    if (operation === "write") {
      if (extras?.png === undefined) await adapter.writeText(text!);
      else {
        const bytes = decodeNativeClipboardBase64(extras.png);
        if (!bytes || !inspectNativeClipboardPng(bytes)) return denied("STREAM_INPUT_DENIED");
        await adapter.writePng!(bytes);
      }
      return { status: "written" };
    }
    if (extras?.sync === true)
      return this.syncReadResult(
        await adapter.readSync!(extras.images === true),
        extras.images === true,
      );
    const value = await adapter.readText();
    return isValidNativeClipboardText(value)
      ? { status: "read", text: value }
      : denied("STREAM_UNAVAILABLE");
  }

  async clipboard(
    sessionId: string,
    operation: "read" | "write",
    authorized: boolean,
    text?: string,
    extras?: NativeClipboardExtras,
  ): Promise<NativeClipboardResult> {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing || this.revokedDevices.has(session.deviceId))
      return denied("STREAM_REVOKED");
    const rejection = this.clipboardRequestDenial(session, operation, authorized, text, extras);
    if (rejection) return denied(rejection);
    const fresh = () =>
      this.sessions.get(sessionId) === session &&
      !session.closing &&
      !this.revokedDevices.has(session.deviceId) &&
      this.options.directory.has(session.sourceId) &&
      this.options.clipboardAllowed?.(session.sourceId, operation) === true;
    if (!fresh()) return denied("STREAM_ACCESS_DENIED");
    if (session.clipboardBusy) return denied("STREAM_UNAVAILABLE");
    if (
      !session.handle ||
      !this.options.clipboard ||
      !session.nativeClipboard ||
      this.options.capabilities.nativeClipboard !== true
    )
      return denied("STREAM_UNAVAILABLE");
    session.clipboardBusy = true;
    try {
      const result = await this.performClipboard(operation, text, extras);
      return fresh() && this.options.capabilities.nativeClipboard === true
        ? result
        : denied("STREAM_REVOKED");
    } catch {
      return denied("STREAM_UNAVAILABLE");
    } finally {
      session.clipboardBusy = false;
    }
  }

  async updateBitrate(
    sessionId: string,
    maxBitrateKbps: number | null,
  ): Promise<StreamBitrateResult> {
    const session = this.sessions.get(sessionId);
    const fresh = () =>
      Boolean(session) &&
      this.sessions.get(sessionId) === session &&
      !session!.closing &&
      !this.revokedDevices.has(session!.deviceId) &&
      this.options.directory.has(session!.sourceId) &&
      this.options.bitrateAllowed?.(session!.sourceId, session!.allowLockedDesktop) !== false;
    if (!fresh()) return denied("STREAM_REVOKED");
    if (!StreamBitrateKbpsSchema.safeParse(maxBitrateKbps).success)
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "invalid" };
    if (
      !session!.liveBitrateUpdate ||
      this.options.capabilities.liveBitrateUpdate !== true ||
      !session!.handle?.updateBitrate
    )
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unsupported" };
    if (session!.bitrateBusy)
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "busy" };
    session!.bitrateBusy = true;
    try {
      const result = await session!.handle!.updateBitrate!(maxBitrateKbps);
      return fresh() ? result : denied("STREAM_REVOKED");
    } catch {
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" };
    } finally {
      session!.bitrateBusy = false;
    }
  }

  async resizeSession(
    sessionId: string,
    size: StreamWindowSizeRequest,
  ): Promise<StreamWindowSizeResult> {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing || this.revokedDevices.has(session.deviceId))
      return denied("STREAM_REVOKED");
    if (session.grant !== "control" || this.options.resizeAllowed?.() === false)
      return denied("STREAM_INPUT_DENIED");
    if (!session.windowResize) return denied("STREAM_RESIZE_UNSUPPORTED");
    if (!StreamWindowSizeRequestSchema.safeParse(size).success)
      return denied("STREAM_RESIZE_FAILED");
    if (!session.handle?.resize) return denied("STREAM_UNAVAILABLE");
    const result = await session.handle.resize(size);
    if (session.closing || this.sessions.get(sessionId) !== session)
      return denied("STREAM_REVOKED");
    return result;
  }

  /** Routes one viewer signal to the session's capture; fail closed. */
  signalSession(sessionId: string, signal: StreamSignal): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing || this.revokedDevices.has(session.deviceId)) return false;
    if (!session.handle) {
      // The capture page can emit its offer while input permission is still
      // pending. Keep the answer/candidates until the pipeline is ready.
      if (session.pendingSignals.length >= 32) return false;
      session.pendingSignals.push(signal);
      return true;
    }
    return session.handle.signal(signal);
  }

  /** Stops capture for every session. The composition root calls this on quit. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const stops: Promise<void>[] = [];
    for (const session of Array.from(this.sessions.values())) {
      stops.push(this.releaseSession(session));
    }
    await Promise.allSettled(stops);
  }

  private async startCapture(
    session: EngineSession,
    options: StreamOpenOptions & { allowLockedDesktop?: boolean; allowSecureDesktop?: boolean },
  ): Promise<void> {
    const limits = this.clampSessionLimits(options);
    let handle: StreamCaptureHandle;
    try {
      handle = await this.options.pipeline.start({
        sessionId: session.sessionId,
        sourceId: session.sourceId,
        encoder: session.encoder,
        grant: session.grant,
        systemAudio: options.systemAudio === true,
        allowLockedDesktop: options.allowLockedDesktop === true,
        allowSecureDesktop: options.allowSecureDesktop === true,
        ...limits,
        ...((session.iceServers ?? this.options.iceServers)?.length
          ? { iceServers: (session.iceServers ?? this.options.iceServers)!.map(copyIceServer) }
          : {}),
        onEnded: (reason) => this.captureEnded(session.sessionId, reason),
        onSignal: (signal) => this.options.onSessionSignal?.(session.sessionId, signal),
        ...(session.directInput
          ? {
              directInput: true,
              onInput: (event: StreamInputEvent) => session.directInput?.input(event),
              onElevated: (message: ElevatedViewerMessage) => this.handleElevated(session, message),
              onElevatedEnd: () => {
                this.options.elevated?.end(session.sessionId);
                this.options.gamepad?.end(session.sessionId);
              },
              ...(this.options.gamepad
                ? {
                    onGamepad: (message: GamepadViewerMessage) =>
                      this.handleGamepad(session, message),
                  }
                : {}),
            }
          : {}),
      });
    } catch {
      // The open response already carried the session and transport token; a
      // failed start retires them so the viewer's next lease check fails closed.
      this.sessions.delete(session.sessionId);
      this.options.onSessionRetired?.(session.sessionId, "capture-error");
      return;
    }
    if (session.closing || this.closed || !this.sessions.has(session.sessionId)) {
      await handle.stop().catch(() => undefined);
      return;
    }
    session.handle = handle;
    for (const signal of session.pendingSignals.splice(0)) handle.signal(signal);
  }

  private captureEnded(sessionId: string, reason: StreamCaptureEndReason): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing) return;
    this.sessions.delete(sessionId);
    session.directInput?.dispose();
    this.options.elevated?.end(sessionId);
    this.options.gamepad?.end(sessionId);
    const handle = session.handle;
    if (handle) void handle.stop().catch(() => undefined);
    this.options.onSessionRetired?.(sessionId, reason);
  }

  private stopSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    void this.releaseSession(session);
  }

  private async releaseSession(session: EngineSession): Promise<void> {
    session.closing = true;
    session.directInput?.dispose();
    this.options.elevated?.end(session.sessionId);
    this.options.gamepad?.end(session.sessionId);
    this.sessions.delete(session.sessionId);
    const handle = session.handle;
    session.handle = null;
    if (handle) await handle.stop().catch(() => undefined);
    this.options.onSessionRetired?.(session.sessionId, "stopped");
  }

  /**
   * Session descriptor for the daemon and viewer. `pointerSpace` and
   * `iceServers` describe what this host accepts and offers, so the viewer can
   * send normalized pointer input and reach media off-LAN.
   */
  private publicSession(session: EngineSession): StreamSessionDescriptor {
    const pointerSpace =
      this.options.pointerSpaceForSource?.(session.sourceId) ??
      this.options.capabilities.pointerSpace;
    return publicSession(session, {
      ...(pointerSpace !== undefined ? { pointerSpace } : {}),
      ...((session.iceServers ?? this.options.iceServers)?.length
        ? { iceServers: (session.iceServers ?? this.options.iceServers)!.map(copyIceServer) }
        : {}),
    });
  }
}

function copyIceServer(server: StreamIceServer): StreamIceServer {
  return {
    ...(Array.isArray(server.urls) ? { urls: [...server.urls] } : { urls: server.urls }),
    ...(server.username !== undefined ? { username: server.username } : {}),
    ...(server.credential !== undefined ? { credential: server.credential } : {}),
  };
}

function clampLimit(
  requested: number | undefined,
  hostMax: number | undefined,
): number | undefined {
  if (requested === undefined) return undefined;
  return hostMax === undefined ? requested : Math.min(requested, hostMax);
}

function publicSession(
  session: EngineSession,
  extras?: { pointerSpace?: "screen" | "normalized"; iceServers?: StreamIceServer[] },
): StreamSessionDescriptor {
  return {
    sessionId: session.sessionId,
    ...(session.liveBitrateUpdate ? { liveBitrateUpdate: true as const } : {}),
    ...(session.textInput ? { textInput: true } : {}),
    ...(session.directInput ? { directInput: true as const } : {}),
    sourceId: session.sourceId,
    grant: session.grant,
    ...(session.windowResize ? { windowResize: true } : {}),
    encoder: session.encoder,
    ...(session.softwareFallback ? { softwareFallback: true } : {}),
    transport: session.transport,
    ...(extras?.pointerSpace !== undefined ? { pointerSpace: extras.pointerSpace } : {}),
    ...(extras?.iceServers !== undefined && extras.iceServers.length > 0
      ? { iceServers: extras.iceServers }
      : {}),
  };
}

function denied(code: StreamDenialCode): { status: "denied"; code: StreamDenialCode } {
  return { status: "denied", code };
}

function copySource(source: StreamSource): StreamSource {
  const copy: StreamSource = {
    sourceId: source.sourceId,
    kind: source.kind,
    title: source.title,
  };
  if (source.detail !== undefined) copy.detail = source.detail;
  if (source.projectTool !== undefined) copy.projectTool = source.projectTool;
  if (source.projectLaunchTarget !== undefined)
    copy.projectLaunchTarget = source.projectLaunchTarget;
  if (source.projectFileExtensions !== undefined)
    copy.projectFileExtensions = [...source.projectFileExtensions];
  if (source.documentLaunchAvailable !== undefined)
    copy.documentLaunchAvailable = source.documentLaunchAvailable;
  if (source.launchAvailable !== undefined) copy.launchAvailable = source.launchAvailable;
  if (source.iconPngDataUrl !== undefined) copy.iconPngDataUrl = source.iconPngDataUrl;
  if (source.available !== undefined) copy.available = source.available;
  if (source.controlAvailable !== undefined) copy.controlAvailable = source.controlAvailable;
  if (source.windowResize !== undefined) copy.windowResize = source.windowResize;
  return copy;
}
