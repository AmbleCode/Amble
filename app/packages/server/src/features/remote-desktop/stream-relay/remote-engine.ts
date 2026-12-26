import {
  isValidNativeClipboardRequest,
  isValidNativeClipboardText,
  type NativeClipboardExtras,
  NativeSnapshotResultSchema,
  NativeAgentInputResultSchema,
  type NativeAgentInputResult,
  type NativeClipboardResult,
  type NativeSnapshotResult,
} from "@getpaseo/protocol/whole-desktop";
import type {
  StreamEngineClipboardRequest,
  StreamEngineClipboardResponse,
  StreamEngineSnapshotResponse,
  StreamEngineAgentInputRequest,
  StreamEngineAgentInputResponse,
} from "@getpaseo/protocol/stream-engine";
import { randomBytes } from "node:crypto";
import { normalizeStreamText } from "@getpaseo/protocol/remote-desktop";
import { supportsVirtualDisplaySelection } from "@getpaseo/protocol/whole-desktop";
import type {
  StreamAppLaunchResult,
  StreamDenialCode,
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
  StreamResolvedAppLaunchDocument,
  StreamWindowSizeRequest,
  StreamWindowSizeResult,
} from "@getpaseo/protocol/remote-desktop";
import type {
  StreamDesktopScreen,
  StreamVirtualDisplayCapability,
  StreamVirtualDisplayCreateResult,
  StreamVirtualDisplaySelection,
  StreamVirtualDisplayRemoveResult,
} from "@getpaseo/protocol/whole-desktop";
import type {
  StreamEngineLaunchRequest,
  StreamEngineLaunchResponse,
  StreamEngineEndedMessage,
  StreamEngineInputLease,
  StreamEngineInputRequest,
  StreamEngineResizeRequest,
  StreamEngineResizeResponse,
  StreamEngineOpenRequest,
  StreamEngineOpenResponse,
  StreamEngineSignalMessage,
  StreamEngineStopMessage,
  StreamEngineVirtualCreateRequest,
  StreamEngineVirtualCreateResponse,
  StreamEngineVirtualRemoveRequest,
  StreamEngineVirtualRemoveResponse,
} from "@getpaseo/protocol/stream-engine";
import { AppLaunchRequests } from "./app-launch-requests.js";
import { WindowSizeRequests } from "./window-size-requests.js";
import { BitrateRequests } from "./bitrate-requests.js";
import { PrivacyCurtainRequests } from "./privacy-curtain-requests.js";
import type {
  StreamDesktopPrivacyCurtainAction,
  StreamDesktopPrivacyCurtainResult,
} from "@getpaseo/protocol/whole-desktop";
import {
  StreamBitrateKbpsSchema,
  type StreamBitrateResult,
} from "@getpaseo/protocol/remote-desktop";
import type {
  StreamEngineBitrateRequest,
  StreamEngineBitrateResponse,
  StreamEnginePrivacyCurtainRequest,
  StreamEnginePrivacyCurtainResponse,
  StreamEngineSnapshotRequest,
} from "@getpaseo/protocol/stream-engine";

/**
 * Daemon-side proxy for the desktop host engine (bridge option (a)).
 *
 * The daemon keeps a cached copy of the engine's source registry and encoder
 * capabilities from registration, so pairing, per-source admission and encoder
 * negotiation stay synchronous and fail closed. Session ids and transport
 * tokens are minted here; the engine receives them in `stream.engine.open`.
 * A capture that later fails or ends retires the session daemon-side, so the
 * viewer's next lease revalidation fails closed.
 */

export interface StreamEngineTransport {
  send(
    message:
      | StreamEngineClipboardRequest
      | StreamEngineSnapshotRequest
      | StreamEngineAgentInputRequest
      | StreamEngineBitrateRequest
      | StreamEnginePrivacyCurtainRequest
      | StreamEngineLaunchRequest
      | StreamEngineOpenRequest
      | StreamEngineStopMessage
      | StreamEngineInputRequest
      | StreamEngineInputLease
      | StreamEngineResizeRequest
      | StreamEngineSignalMessage
      | StreamEngineVirtualCreateRequest
      | StreamEngineVirtualRemoveRequest,
  ): void;
}

export interface StreamEngineRegistration {
  sources: StreamSource[];
  desktopScreens?: StreamDesktopScreen[];
  virtualDisplay?: StreamVirtualDisplayCapability;
  capabilities: StreamHostCapabilities;
  /** COMPAT(streamIce): added 2026-09-21; published with each opened session. */
  iceServers?: StreamIceServer[];
}

interface RemoteSession extends StreamSessionDescriptor {
  deviceId: string;
  nativeClipboard: boolean;
}

/** A GNOME portal create waits for a person, so its bound covers the consent window. */
const VIRTUAL_CREATE_TIMEOUT_MS = 90_000;
const VIRTUAL_REMOVE_TIMEOUT_MS = 15_000;

export class RemoteStreamEngine implements StreamEngineHost {
  private readonly bitrates: BitrateRequests;
  private readonly curtains: PrivacyCurtainRequests;
  private readonly clipboardPending = new Map<
    string,
    {
      sessionId: string;
      operation: "read" | "write";
      sync: boolean;
      images: boolean;
      settle: (result: NativeClipboardResult) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  /** ADR-0158: at most one outstanding still-frame request, keyed by request id. */
  private readonly snapshotPending = new Map<
    string,
    {
      sourceId: string;
      settle: (result: NativeSnapshotResult) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  /** ADR-0165: at most one outstanding agent input batch, keyed by request id. */
  private readonly agentInputPending = new Map<
    string,
    { settle: (result: NativeAgentInputResult) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private readonly appLaunches: AppLaunchRequests;
  private readonly windowSizes: WindowSizeRequests;
  private sources: StreamSource[];
  private desktopScreens: StreamDesktopScreen[];
  private virtualDisplay: StreamVirtualDisplayCapability | undefined;
  private readonly virtualPending = new Map<
    string,
    {
      settle: (result: StreamVirtualDisplayCreateResult | StreamVirtualDisplayRemoveResult) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private readonly timedOutVirtualCreates = new Set<string>();
  private capabilities: StreamHostCapabilities;
  private iceServers: StreamIceServer[];
  private readonly sessions = new Map<string, RemoteSession>();
  private readonly revokedDevices = new Set<string>();

  constructor(
    registration: StreamEngineRegistration,
    private readonly transport: StreamEngineTransport,
  ) {
    this.appLaunches = new AppLaunchRequests((message) => this.transport.send(message));
    this.windowSizes = new WindowSizeRequests((message) => this.transport.send(message));
    this.bitrates = new BitrateRequests((message) => this.transport.send(message));
    this.curtains = new PrivacyCurtainRequests((message) => this.transport.send(message));
    this.sources = registration.sources.map(copySource);
    this.desktopScreens = registration.desktopScreens?.map((screen) => ({ ...screen })) ?? [];
    this.virtualDisplay = registration.virtualDisplay;
    this.capabilities = {
      ...registration.capabilities,
      encoders: [...registration.capabilities.encoders],
    };
    this.iceServers = copyIceServers(registration.iceServers);
  }

  updateRegistration(registration: StreamEngineRegistration): void {
    this.sources = registration.sources.map(copySource);
    this.desktopScreens = registration.desktopScreens?.map((screen) => ({ ...screen })) ?? [];
    this.virtualDisplay = registration.virtualDisplay;
    this.capabilities = {
      ...registration.capabilities,
      encoders: [...registration.capabilities.encoders],
    };
    this.iceServers = copyIceServers(registration.iceServers);
  }

  updateBitrate(sessionId: string, maxBitrateKbps: number | null): Promise<StreamBitrateResult> {
    const session = this.sessions.get(sessionId);
    const fresh = () =>
      this.sessions.get(sessionId) === session &&
      Boolean(session) &&
      !this.revokedDevices.has(session!.deviceId) &&
      this.desktopScreens.some((screen) => screen.id === session!.sourceId);
    if (!fresh()) return Promise.resolve(denied("STREAM_REVOKED"));
    if (!StreamBitrateKbpsSchema.safeParse(maxBitrateKbps).success)
      return Promise.resolve({ ...denied("STREAM_UNAVAILABLE"), reason: "invalid" });
    if (!session!.liveBitrateUpdate || this.capabilities.liveBitrateUpdate !== true)
      return Promise.resolve({ ...denied("STREAM_UNAVAILABLE"), reason: "unsupported" });
    return this.bitrates.request(
      sessionId,
      maxBitrateKbps,
      () => fresh() && this.capabilities.liveBitrateUpdate === true,
    );
  }

  handleBitrateResponse(message: StreamEngineBitrateResponse): void {
    this.bitrates.response(message);
  }

  /** COMPAT(privacyCurtain): true only while the registered engine says it can cover the screen. */
  privacyCurtainAvailable(): boolean {
    return this.capabilities.privacyCurtain === true;
  }

  privacyCurtain(
    action: StreamDesktopPrivacyCurtainAction,
  ): Promise<StreamDesktopPrivacyCurtainResult> {
    if (!this.privacyCurtainAvailable())
      return Promise.resolve({ ...denied("STREAM_UNAVAILABLE"), reason: "unsupported" });
    return this.curtains.request(action);
  }

  releasePrivacyCurtain(): void {
    if (this.privacyCurtainAvailable()) this.curtains.releaseQuietly();
  }

  handlePrivacyCurtainResponse(message: StreamEnginePrivacyCurtainResponse): void {
    this.curtains.response(message);
  }

  clipboard(
    sessionId: string,
    operation: "read" | "write",
    text?: string,
    extras?: NativeClipboardExtras,
  ): Promise<NativeClipboardResult> {
    const session = this.sessions.get(sessionId);
    if (!session || this.revokedDevices.has(session.deviceId))
      return Promise.resolve(denied("STREAM_REVOKED"));
    if (
      !session.nativeClipboard ||
      this.capabilities.nativeClipboard !== true ||
      !this.desktopScreens.some((screen) => screen.id === session.sourceId)
    )
      return Promise.resolve(denied("STREAM_UNAVAILABLE"));
    if (operation === "write" && session.grant !== "control")
      return Promise.resolve(denied("STREAM_INPUT_DENIED"));
    if (!isValidNativeClipboardRequest(operation, text, extras))
      return Promise.resolve(denied("STREAM_INPUT_DENIED"));
    if (
      (extras?.png !== undefined || extras?.sync === true) &&
      this.capabilities.nativeClipboardSync !== true
    )
      return Promise.resolve(denied("STREAM_UNAVAILABLE"));
    if (
      [...this.clipboardPending.values()].some((pending) => pending.sessionId === sessionId) ||
      this.clipboardPending.size >= 8
    )
      return Promise.resolve(denied("STREAM_UNAVAILABLE"));
    const requestId = `clipboard-${randomBytes(16).toString("hex")}`;
    return new Promise((resolve) => {
      const settle = (result: NativeClipboardResult) => {
        resolve(
          this.sessions.get(sessionId) === session &&
            !this.revokedDevices.has(session.deviceId) &&
            this.capabilities.nativeClipboard === true &&
            this.desktopScreens.some((screen) => screen.id === session.sourceId)
            ? result
            : denied("STREAM_REVOKED"),
        );
      };
      const timer = setTimeout(
        () => this.finishClipboard(requestId, denied("STREAM_UNAVAILABLE")),
        5_000,
      );
      timer.unref?.();
      this.clipboardPending.set(requestId, {
        sessionId,
        operation,
        sync: extras?.sync === true,
        images: extras?.images === true,
        settle,
        timer,
      });
      try {
        this.transport.send({
          type: "stream.engine.clipboard.request",
          requestId,
          sessionId,
          operation,
          authorized: true,
          ...(text !== undefined ? { text } : {}),
          ...(extras?.png !== undefined ? { png: extras.png } : {}),
          ...(extras?.sync === true ? { sync: true } : {}),
          ...(extras?.images === true ? { images: true } : {}),
          ...(extras?.auto === true ? { auto: true } : {}),
        });
      } catch {
        this.finishClipboard(requestId, denied("STREAM_UNAVAILABLE"));
      }
    });
  }
  handleClipboardResponse(message: StreamEngineClipboardResponse): void {
    const pending = this.clipboardPending.get(message.payload.requestId);
    if (!pending || pending.sessionId !== message.payload.sessionId) return;
    const result = message.payload.result;
    if (
      (result.status === "read" &&
        (pending.operation !== "read" || !isValidNativeClipboardText(result.text))) ||
      (result.status === "written" && pending.operation !== "write") ||
      ((result.status === "concealed" || result.status === "empty") &&
        (pending.operation !== "read" || !pending.sync)) ||
      (result.status === "image" &&
        (pending.operation !== "read" || !pending.sync || !pending.images))
    )
      this.finishClipboard(message.payload.requestId, denied("STREAM_UNAVAILABLE"));
    else this.finishClipboard(message.payload.requestId, result);
  }
  private finishClipboard(requestId: string, result: NativeClipboardResult): void {
    const pending = this.clipboardPending.get(requestId);
    if (!pending) return;
    this.clipboardPending.delete(requestId);
    clearTimeout(pending.timer);
    pending.settle(result);
  }

  private cancelClipboard(sessionId: string): void {
    for (const [id, pending] of this.clipboardPending)
      if (pending.sessionId === sessionId) this.finishClipboard(id, denied("STREAM_REVOKED"));
  }

  /** True only when the registered engine advertises still frames and lists a native screen. */
  nativeSnapshotAvailable(): boolean {
    return this.capabilities.nativeSnapshot === true && this.desktopScreens.length > 0;
  }

  /** Native screens the registered engine currently lists, for agent session admission. */
  listNativeScreens(): { id: string; name: string }[] {
    return this.desktopScreens.map((screen) => ({ id: screen.id, name: screen.label }));
  }

  /**
   * One still frame of a listed native screen (ADR-0158). The caller has already enforced Owner approval,
   * plan, rate and size. One request at a time, a five-second deadline, no retry, and a reply for a screen
   * or capability that has since gone is never delivered.
   */
  snapshot(
    sourceId: string,
    size: { maxWidth: number; maxHeight: number; quality: number },
  ): Promise<NativeSnapshotResult> {
    if (this.capabilities.nativeSnapshot !== true)
      return Promise.resolve(denied("STREAM_UNAVAILABLE"));
    if (!this.desktopScreens.some((screen) => screen.id === sourceId)) {
      return Promise.resolve({ status: "unavailable", reason: "no-source" });
    }
    if (this.snapshotPending.size > 0) return Promise.resolve(denied("STREAM_UNAVAILABLE"));
    const requestId = `snapshot-${randomBytes(16).toString("hex")}`;
    return new Promise((resolve) => {
      const settle = (result: NativeSnapshotResult) => {
        resolve(
          this.capabilities.nativeSnapshot === true &&
            this.desktopScreens.some((screen) => screen.id === sourceId)
            ? result
            : denied("STREAM_REVOKED"),
        );
      };
      const timer = setTimeout(
        () => this.finishSnapshot(requestId, { status: "unavailable", reason: "failed" }),
        5_000,
      );
      timer.unref?.();
      this.snapshotPending.set(requestId, { sourceId, settle, timer });
      try {
        this.transport.send({
          type: "stream.engine.snapshot.request",
          requestId,
          sourceId,
          authorized: true,
          maxWidth: size.maxWidth,
          maxHeight: size.maxHeight,
          quality: size.quality,
        });
      } catch {
        this.finishSnapshot(requestId, { status: "unavailable", reason: "failed" });
      }
    });
  }

  handleSnapshotResponse(message: StreamEngineSnapshotResponse): void {
    const pending = this.snapshotPending.get(message.payload.requestId);
    if (!pending || pending.sourceId !== message.payload.sourceId) return;
    const parsed = NativeSnapshotResultSchema.safeParse(message.payload.result);
    this.finishSnapshot(
      message.payload.requestId,
      parsed.success ? parsed.data : { status: "unavailable", reason: "failed" },
    );
  }

  private finishSnapshot(requestId: string, result: NativeSnapshotResult): void {
    const pending = this.snapshotPending.get(requestId);
    if (!pending) return;
    this.snapshotPending.delete(requestId);
    clearTimeout(pending.timer);
    pending.settle(result);
  }

  nativeAgentInputAvailable(): boolean {
    return this.capabilities.nativeAgentInput === true && this.desktopScreens.length > 0;
  }

  /** One agent action on a listed screen (ADR-0165). One at a time and no retry: a lost reply is a failure. */
  agentInput(sourceId: string, events: StreamInputEvent[]): Promise<NativeAgentInputResult> {
    const unavailable = (reason: "unsupported" | "no-source" | "busy" | "failed") =>
      ({ status: "unavailable", reason }) as const;
    if (this.capabilities.nativeAgentInput !== true)
      return Promise.resolve(unavailable("unsupported"));
    if (!this.desktopScreens.some((screen) => screen.id === sourceId))
      return Promise.resolve(unavailable("no-source"));
    if (this.agentInputPending.size > 0) return Promise.resolve(unavailable("busy"));
    const requestId = `agent-input-${randomBytes(16).toString("hex")}`;
    return new Promise((resolve) => {
      const timer = setTimeout(
        () => this.finishAgentInput(requestId, unavailable("failed")),
        15_000,
      );
      timer.unref?.();
      this.agentInputPending.set(requestId, { settle: resolve, timer });
      try {
        this.transport.send({
          type: "stream.engine.agent-input.request",
          requestId,
          sourceId,
          authorized: true,
          events,
        });
      } catch {
        this.finishAgentInput(requestId, unavailable("failed"));
      }
    });
  }

  handleAgentInputResponse(message: StreamEngineAgentInputResponse): void {
    const parsed = NativeAgentInputResultSchema.safeParse(message.payload.result);
    this.finishAgentInput(
      message.payload.requestId,
      parsed.success ? parsed.data : { status: "unavailable", reason: "failed" },
    );
  }

  private finishAgentInput(requestId: string, result: NativeAgentInputResult): void {
    const pending = this.agentInputPending.get(requestId);
    if (!pending) return;
    this.agentInputPending.delete(requestId);
    clearTimeout(pending.timer);
    pending.settle(result);
  }

  launchSource(
    sourceId: string,
    document?: StreamResolvedAppLaunchDocument,
  ): Promise<StreamAppLaunchResult> {
    if (
      (document && this.capabilities.appDocumentLaunch !== true) ||
      !this.sources.some(
        (source) =>
          source.sourceId === sourceId &&
          source.launchAvailable === true &&
          (!document ||
            (source.documentLaunchAvailable === true &&
              source.projectLaunchTarget === document.kind)),
      )
    )
      return Promise.resolve(denied("STREAM_UNAVAILABLE"));
    return this.appLaunches.launch(sourceId, document);
  }

  handleLaunchResponse(message: StreamEngineLaunchResponse): void {
    this.appLaunches.respond(message);
  }

  listSources(): StreamSource[] {
    return this.sources.map(copySource);
  }

  listDesktopScreens(): StreamDesktopScreen[] {
    return this.desktopScreens.map((screen) => ({ ...screen }));
  }

  virtualDisplayCapability(): StreamVirtualDisplayCapability | undefined {
    return this.virtualDisplay
      ? { ...this.virtualDisplay, modes: this.virtualDisplay.modes.map((mode) => ({ ...mode })) }
      : undefined;
  }

  async createVirtualDisplay(
    mode: StreamVirtualDisplaySelection,
  ): Promise<StreamVirtualDisplayCreateResult> {
    if (this.virtualDisplay?.state !== "ready")
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-ready" };
    if (!supportsVirtualDisplaySelection(this.virtualDisplay, mode))
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "invalid-mode" };
    if (this.virtualDisplay.activeScreenId || this.virtualPending.size > 0)
      return { status: "denied", code: "STREAM_DESKTOP_BUSY", reason: "busy" };
    const requestId = `virtual-create-${randomBytes(16).toString("hex")}`;
    return this.virtualRequest<StreamVirtualDisplayCreateResult>(requestId, {
      type: "stream.engine.virtual.create.request",
      requestId,
      mode,
    });
  }

  async removeVirtualDisplay(screenId: string): Promise<StreamVirtualDisplayRemoveResult> {
    if (this.virtualPending.size > 0)
      return { status: "denied", code: "STREAM_DESKTOP_BUSY", reason: "busy" };
    if (
      this.virtualDisplay?.activeScreenId !== screenId ||
      !this.desktopScreens.some((screen) => screen.id === screenId && screen.kind === "virtual")
    )
      return { status: "denied", code: "STREAM_ACCESS_DENIED", reason: "not-owned" };
    const requestId = `virtual-remove-${randomBytes(16).toString("hex")}`;
    return this.virtualRequest<StreamVirtualDisplayRemoveResult>(requestId, {
      type: "stream.engine.virtual.remove.request",
      requestId,
      screenId,
    });
  }

  handleVirtualCreateResponse(message: StreamEngineVirtualCreateResponse): void {
    if (!this.virtualPending.has(message.payload.requestId)) {
      if (
        this.timedOutVirtualCreates.delete(message.payload.requestId) &&
        message.payload.result.status === "created"
      )
        this.cleanupVirtualScreen(message.payload.result.screenId);
      return;
    }
    const result = message.payload.result;
    if (
      result.status === "created" &&
      (!this.desktopScreens.some(
        (screen) => screen.id === result.screenId && screen.kind === "virtual",
      ) ||
        this.virtualDisplay?.activeScreenId !== result.screenId)
    ) {
      // A buggy engine must not leave a created but unregistered display orphaned.
      this.cleanupVirtualScreen(result.screenId);
      this.settleVirtualRequest(message.payload.requestId, {
        status: "denied",
        code: "STREAM_UNAVAILABLE",
        reason: "create-failed",
      });
      return;
    }
    this.settleVirtualRequest(message.payload.requestId, result);
  }

  handleVirtualRemoveResponse(message: StreamEngineVirtualRemoveResponse): void {
    const result = message.payload.result;
    const verified =
      result.status === "removed" &&
      (this.desktopScreens.some((screen) => screen.kind === "virtual") ||
        this.virtualDisplay?.activeScreenId)
        ? {
            status: "denied" as const,
            code: "STREAM_UNAVAILABLE" as const,
            reason: "remove-failed" as const,
          }
        : result;
    this.settleVirtualRequest(message.payload.requestId, verified);
  }

  private virtualRequest<
    T extends StreamVirtualDisplayCreateResult | StreamVirtualDisplayRemoveResult,
  >(
    requestId: string,
    message: StreamEngineVirtualCreateRequest | StreamEngineVirtualRemoveRequest,
  ): Promise<T> {
    return new Promise((resolve) => {
      const settle = (
        result: StreamVirtualDisplayCreateResult | StreamVirtualDisplayRemoveResult,
      ) => resolve(result as T);
      // Create can wait for a person in a portal consent dialog; a late reply is
      // still bound to its request id and its screen is torn down on arrival.
      const isCreate = message.type === "stream.engine.virtual.create.request";
      const timer = setTimeout(
        () => {
          if (isCreate) {
            if (this.timedOutVirtualCreates.size >= 8)
              this.timedOutVirtualCreates.delete(
                this.timedOutVirtualCreates.values().next().value!,
              );
            this.timedOutVirtualCreates.add(requestId);
            const active = this.virtualDisplay?.activeScreenId;
            if (
              active &&
              this.desktopScreens.some(
                (screen) => screen.id === active && screen.kind === "virtual",
              )
            )
              this.cleanupVirtualScreen(active);
          }
          this.settleVirtualRequest(requestId, {
            status: "denied",
            code: "STREAM_UNAVAILABLE",
            reason: "not-ready",
          });
        },
        isCreate ? VIRTUAL_CREATE_TIMEOUT_MS : VIRTUAL_REMOVE_TIMEOUT_MS,
      );
      timer.unref?.();
      this.virtualPending.set(requestId, { settle, timer });
      try {
        this.transport.send(message);
      } catch {
        this.settleVirtualRequest(requestId, {
          status: "denied",
          code: "STREAM_UNAVAILABLE",
          reason: "not-ready",
        });
      }
    });
  }

  private settleVirtualRequest(
    requestId: string,
    result: StreamVirtualDisplayCreateResult | StreamVirtualDisplayRemoveResult,
  ): void {
    const pending = this.virtualPending.get(requestId);
    if (!pending) return;
    this.virtualPending.delete(requestId);
    clearTimeout(pending.timer);
    pending.settle(result);
  }

  private cleanupVirtualScreen(screenId: string): void {
    try {
      this.transport.send({
        type: "stream.engine.virtual.remove.request",
        requestId: `virtual-cleanup-${randomBytes(16).toString("hex")}`,
        screenId,
      });
    } catch {
      /* Engine disposal also closes its owned native helper. */
    }
  }

  /** This admission path never reads per-app grants or exposes screens as apps. */
  openDesktopSession(
    options: Omit<StreamOpenOptions, "sourceId"> & {
      screenId: string;
      allowLockedDesktop?: boolean;
      allowSecureDesktop?: boolean;
      iceServers?: StreamIceServer[];
    },
  ): StreamOpenOutcome {
    if (!options.paired) return denied("STREAM_PAIRING_REQUIRED");
    if (this.revokedDevices.has(options.deviceId)) return denied("STREAM_REVOKED");
    if (!this.desktopScreens.some((screen) => screen.id === options.screenId))
      return denied("STREAM_SIBLING_DENIED");
    return this.openCaptureSession({ ...options, sourceId: options.screenId });
  }

  getCapabilities(): StreamHostCapabilities {
    return {
      ...this.capabilities,
      encoders: [...this.capabilities.encoders],
      ...(this.capabilities.videoPreferences
        ? { videoPreferences: [...this.capabilities.videoPreferences] }
        : {}),
    };
  }

  openSession(options: StreamOpenOptions & { iceServers?: StreamIceServer[] }): StreamOpenOutcome {
    if (!options.paired) return denied("STREAM_PAIRING_REQUIRED");
    if (this.revokedDevices.has(options.deviceId)) return denied("STREAM_REVOKED");
    if (!this.sources.some((source) => source.sourceId === options.sourceId))
      return denied("STREAM_SIBLING_DENIED");
    // App admission can never inherit desktop-owner authority, even if a
    // malformed internal caller supplies an extra property.
    return this.openCaptureSession({ ...options, allowSecureDesktop: false });
  }

  private lockedDesktopConsent(
    sourceId: string,
    allowLockedDesktop = false,
  ): { allowLockedDesktop?: true } {
    return allowLockedDesktop === true &&
      this.desktopScreens.some((screen) => screen.id === sourceId)
      ? { allowLockedDesktop: true }
      : {};
  }

  private openCaptureSession(
    options: StreamOpenOptions & {
      iceServers?: StreamIceServer[];
      allowLockedDesktop?: boolean;
      allowSecureDesktop?: boolean;
    },
  ): StreamOpenOutcome {
    const encoder = options.requestedEncoder ?? this.capabilities.encoders[0];
    if (encoder === undefined || !this.capabilities.encoders.includes(encoder))
      return denied("STREAM_ENCODER_UNSUPPORTED");

    const session: RemoteSession = {
      sessionId: `engine-${randomBytes(16).toString("hex")}`,
      deviceId: options.deviceId,
      nativeClipboard: this.capabilities.nativeClipboard === true,
      sourceId: options.sourceId,
      grant: options.grant,
      ...this.liveBitrateDescriptor(options.sourceId),
      ...(options.grant === "control" && this.capabilities.textInput === true
        ? { textInput: true }
        : {}),
      ...this.directInputField(options),
      ...(options.grant === "control" &&
      this.sources.some(
        (source) => source.sourceId === options.sourceId && source.windowResize === true,
      )
        ? { windowResize: true }
        : {}),
      encoder,
      softwareFallback: encoder === "software" && this.capabilities.encoders[0] !== "software",
      transport: randomBytes(24).toString("base64url"),
      ...(options.iceServers?.length ? { iceServers: copyIceServers(options.iceServers) } : {}),
    };
    this.sessions.set(session.sessionId, session);
    this.transport.send({
      type: "stream.engine.open.request",
      requestId: session.sessionId,
      sessionId: session.sessionId,
      sourceId: session.sourceId,
      grant: session.grant,
      ...(options.systemAudio !== undefined ? { systemAudio: options.systemAudio === true } : {}),
      ...this.lockedDesktopConsent(session.sourceId, options.allowLockedDesktop),
      ...this.secureDesktopAuthority(session.sourceId, options.allowSecureDesktop),
      ...(options.requestedEncoder !== undefined
        ? { requestedEncoder: options.requestedEncoder }
        : {}),
      ...(options.maxWidth !== undefined ? { maxWidth: options.maxWidth } : {}),
      ...(options.maxHeight !== undefined ? { maxHeight: options.maxHeight } : {}),
      ...(options.maxBitrateKbps !== undefined ? { maxBitrateKbps: options.maxBitrateKbps } : {}),
      ...(options.maxFrameRate !== undefined ? { maxFrameRate: options.maxFrameRate } : {}),
      ...this.videoPreferenceField(options),
      ...(session.directInput ? { directInput: true as const } : {}),
      ...(options.iceServers?.length ? { iceServers: copyIceServers(options.iceServers) } : {}),
    });
    return { status: "opened", session: this.publicSession(session) };
  }

  /** A direct input channel needs a willing viewer, a capable engine and a controlled screen. */
  private directInputField(options: StreamOpenOptions): { directInput?: true } {
    return options.directInput === true &&
      options.grant === "control" &&
      this.capabilities.directInput === true &&
      this.desktopScreens.some((screen) => screen.id === options.sourceId)
      ? { directInput: true }
      : {};
  }

  /**
   * Tells the engine how long it may apply this session's direct input. The
   * caller has just checked the session's authority; zero withdraws it.
   */
  grantDirectInput(sessionId: string, ttlMs: number, allowLockedDesktop = false): void {
    const session = this.sessions.get(sessionId);
    if (!session?.directInput) return;
    const allowed = !this.revokedDevices.has(session.deviceId);
    this.transport.send({
      type: "stream.engine.input.lease",
      sessionId,
      issuedAtMs: Date.now(),
      ttlMs: allowed ? ttlMs : 0,
      ...this.lockedDesktopConsent(session.sourceId, allowLockedDesktop),
    });
  }

  private liveBitrateDescriptor(sourceId: string): { liveBitrateUpdate?: true } {
    return this.capabilities.liveBitrateUpdate === true &&
      this.desktopScreens.some((screen) => screen.id === sourceId)
      ? { liveBitrateUpdate: true }
      : {};
  }

  private secureDesktopAuthority(sourceId: string, allowed = false): { allowSecureDesktop?: true } {
    return allowed === true && this.desktopScreens.some((screen) => screen.id === sourceId)
      ? { allowSecureDesktop: true }
      : {};
  }

  /** Never send a new preference to a previous engine bridge. */
  private videoPreferenceField(
    options: StreamOpenOptions,
  ): Pick<StreamOpenOptions, "videoPreference"> {
    return options.videoPreference &&
      this.capabilities.videoPreferences?.includes(options.videoPreference)
      ? { videoPreference: options.videoPreference }
      : {};
  }

  /** Engine answer to `stream.engine.open`; a denial retires the session. */
  handleOpenResponse(response: StreamEngineOpenResponse): void {
    const { sessionId, result } = response.payload;
    const session = this.sessions.get(sessionId);
    if (!session) return;
    if (result.status === "denied") {
      this.bitrates.cancel(sessionId);
      this.windowSizes.cancel(sessionId);
      this.sessions.delete(sessionId);
      return;
    }
    session.encoder = result.encoder;
    session.softwareFallback = result.softwareFallback === true;
  }

  handleEnded(message: StreamEngineEndedMessage): void {
    this.bitrates.cancel(message.payload.sessionId);
    this.cancelClipboard(message.payload.sessionId);
    this.windowSizes.cancel(message.payload.sessionId);
    this.sessions.delete(message.payload.sessionId);
  }

  closeSession(sessionId: string): void {
    this.stopSession(sessionId);
  }

  dispose(): void {
    this.curtains.dispose();
    for (const requestId of this.snapshotPending.keys())
      this.finishSnapshot(requestId, denied("STREAM_REVOKED"));
    for (const requestId of this.agentInputPending.keys())
      this.finishAgentInput(requestId, { status: "unavailable", reason: "failed" });
    this.appLaunches.dispose();
    this.timedOutVirtualCreates.clear();
    for (const requestId of this.virtualPending.keys())
      this.settleVirtualRequest(requestId, {
        status: "denied",
        code: "STREAM_UNAVAILABLE",
        reason: "not-ready",
      });
    for (const sessionId of this.sessions.keys()) this.stopSession(sessionId);
  }

  revokeSession(sessionId: string): void {
    this.stopSession(sessionId);
  }

  revokeDevice(deviceId: string): void {
    this.revokedDevices.add(deviceId);
    for (const session of Array.from(this.sessions.values())) {
      if (session.deviceId === deviceId) this.stopSession(session.sessionId);
    }
  }

  getSession(sessionId: string): StreamSessionDescriptor | null {
    const session = this.sessions.get(sessionId);
    return session ? this.publicSession(session) : null;
  }

  sessionOwner(sessionId: string): string | null {
    return this.sessions.get(sessionId)?.deviceId ?? null;
  }

  sendInput(
    sessionId: string,
    event: StreamInputEvent,
    allowLockedDesktop = false,
  ): StreamInputOutcome {
    const session = this.sessions.get(sessionId);
    if (!session || this.revokedDevices.has(session.deviceId)) return denied("STREAM_REVOKED");
    if (session.grant !== "control") return denied("STREAM_INPUT_DENIED");
    if (event.kind === "text") {
      if (session.textInput !== true) return denied("STREAM_INPUT_DENIED");
      const text = normalizeStreamText(event.text);
      if (text === null) return denied("STREAM_INPUT_DENIED");
      event = { kind: "text", text };
    }
    this.transport.send({
      type: "stream.engine.input.request",
      requestId: `${sessionId}:${Date.now()}`,
      sessionId,
      event,
      ...this.lockedDesktopConsent(session.sourceId, allowLockedDesktop),
    });
    return { status: "accepted" };
  }

  resizeSession(sessionId: string, size: StreamWindowSizeRequest): Promise<StreamWindowSizeResult> {
    const session = this.sessions.get(sessionId);
    if (!session || this.revokedDevices.has(session.deviceId))
      return Promise.resolve(denied("STREAM_REVOKED"));
    if (session.grant !== "control") return Promise.resolve(denied("STREAM_INPUT_DENIED"));
    if (
      session.windowResize !== true ||
      !this.sources.some(
        (source) => source.sourceId === session.sourceId && source.windowResize === true,
      )
    )
      return Promise.resolve(denied("STREAM_RESIZE_UNSUPPORTED"));
    return this.windowSizes.request(sessionId, size);
  }

  handleResizeResponse(message: StreamEngineResizeResponse): void {
    this.windowSizes.response(message);
  }

  /** Routes one viewer signal to the host engine. Unknown sessions fail closed. */
  signalSession(sessionId: string, signal: StreamSignal): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || this.revokedDevices.has(session.deviceId)) return false;
    this.transport.send({ type: "stream.engine.signal", payload: { sessionId, signal } });
    return true;
  }

  private stopSession(sessionId: string): void {
    this.bitrates.cancel(sessionId);
    this.cancelClipboard(sessionId);
    this.windowSizes.cancel(sessionId);
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.sessions.delete(sessionId);
    this.transport.send({ type: "stream.engine.stop", payload: { sessionId } });
  }

  /**
   * A session's own ICE servers win; the registered host list is the fallback.
   * An empty result omits the field entirely.
   */
  private sessionIceServers(session: RemoteSession): { iceServers?: StreamIceServer[] } {
    if ((session.iceServers?.length ?? 0) > 0)
      return { iceServers: copyIceServers(session.iceServers) };
    if (this.iceServers.length > 0) return { iceServers: copyIceServers(this.iceServers) };
    return {};
  }

  /**
   * Session descriptor for the viewer. `pointerSpace` and `iceServers` come
   * from the registration, so both doors publish identical capabilities.
   */
  private publicSession(session: RemoteSession): StreamSessionDescriptor {
    return publicSession(session, {
      ...(this.capabilities.pointerSpace !== undefined
        ? { pointerSpace: this.capabilities.pointerSpace }
        : {}),
      ...this.sessionIceServers(session),
    });
  }
}

/**
 * Stable engine slot for the daemon. The control plane holds this instance for
 * the process lifetime; a registering desktop activates its engine and a
 * disconnect deactivates it. With no engine every method fails closed.
 */
export class StreamEngineRegistry implements StreamEngineHost {
  private engine: RemoteStreamEngine | null = null;
  /**
   * Viewer sinks keyed by stream session id. A viewer session binds itself
   * when it opens a stream; engine signals for that session route here and
   * nowhere else. Sinks are released on stop and on viewer teardown.
   */
  private readonly viewerSinks = new Map<string, (signal: StreamSignal) => void>();
  private readonly pendingSignals = new Map<string, StreamSignal[]>();

  private readonly listeners = new Set<() => void>();

  /**
   * Runs when an engine appears or disappears. Hosts publish `server_info`
   * features (`streamRemoteApp`) from `hasEngine()`, and the desktop registers
   * after clients have already connected, so they must republish on this.
   */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyChange(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* A failing observer must not break engine registration. */
      }
    }
  }

  activate(engine: RemoteStreamEngine): void {
    const hadEngine = this.engine !== null;
    if (this.engine && this.engine !== engine) this.engine.dispose();
    this.engine = engine;
    if (!hadEngine) this.notifyChange();
  }

  deactivate(engine: RemoteStreamEngine): void {
    engine.dispose();
    if (this.engine === engine) {
      this.engine = null;
      this.notifyChange();
    }
  }

  hasEngine(): boolean {
    return this.engine !== null;
  }
  nativeSnapshotAvailable(): boolean {
    return this.engine?.nativeSnapshotAvailable() ?? false;
  }
  snapshot(
    sourceId: string,
    size: { maxWidth: number; maxHeight: number; quality: number },
  ): Promise<NativeSnapshotResult> {
    return this.engine?.snapshot(sourceId, size) ?? Promise.resolve(denied("STREAM_UNAVAILABLE"));
  }
  nativeAgentInputAvailable(): boolean {
    return this.engine?.nativeAgentInputAvailable() ?? false;
  }
  privacyCurtainAvailable(): boolean {
    return this.engine?.privacyCurtainAvailable() ?? false;
  }
  privacyCurtain(
    action: StreamDesktopPrivacyCurtainAction,
  ): Promise<StreamDesktopPrivacyCurtainResult> {
    return (
      this.engine?.privacyCurtain(action) ??
      Promise.resolve({ ...denied("STREAM_UNAVAILABLE"), reason: "unsupported" })
    );
  }
  releasePrivacyCurtain(): void {
    this.engine?.releasePrivacyCurtain();
  }
  agentInput(sourceId: string, events: StreamInputEvent[]): Promise<NativeAgentInputResult> {
    return (
      this.engine?.agentInput(sourceId, events) ??
      Promise.resolve({ status: "unavailable", reason: "unsupported" })
    );
  }
  listDesktopScreens(): StreamDesktopScreen[] {
    return this.engine?.listDesktopScreens() ?? [];
  }
  virtualDisplayCapability(): StreamVirtualDisplayCapability | undefined {
    return this.engine?.virtualDisplayCapability();
  }
  createVirtualDisplay(
    mode: StreamVirtualDisplaySelection,
  ): Promise<StreamVirtualDisplayCreateResult> {
    return (
      this.engine?.createVirtualDisplay(mode) ??
      Promise.resolve({
        status: "denied",
        code: "STREAM_UNAVAILABLE",
        reason: "not-ready",
      })
    );
  }
  removeVirtualDisplay(screenId: string): Promise<StreamVirtualDisplayRemoveResult> {
    return (
      this.engine?.removeVirtualDisplay(screenId) ??
      Promise.resolve({
        status: "denied",
        code: "STREAM_UNAVAILABLE",
        reason: "not-ready",
      })
    );
  }
  openDesktopSession(
    options: Omit<StreamOpenOptions, "sourceId"> & {
      screenId: string;
      allowLockedDesktop?: boolean;
      allowSecureDesktop?: boolean;
      iceServers?: StreamIceServer[];
    },
  ): StreamOpenOutcome {
    return this.engine?.openDesktopSession(options) ?? denied("STREAM_UNAVAILABLE");
  }

  /** Binds the viewer that owns a stream session. Returns its unsubscribe. */
  bindViewer(sessionId: string, sink: (signal: StreamSignal) => void): () => void {
    this.viewerSinks.set(sessionId, sink);
    for (const signal of this.pendingSignals.get(sessionId) ?? []) sink(signal);
    this.pendingSignals.delete(sessionId);
    return () => {
      if (this.viewerSinks.get(sessionId) === sink) this.viewerSinks.delete(sessionId);
    };
  }

  /** Routes one host signal to the bound viewer. No sink means no delivery. */
  deliverSignal(sessionId: string, signal: StreamSignal): void {
    const sink = this.viewerSinks.get(sessionId);
    if (sink) sink(signal);
    else if (this.engine?.getSession(sessionId)) {
      const pending = this.pendingSignals.get(sessionId) ?? [];
      if (pending.length < 32 && this.pendingSignals.size < 8) {
        pending.push(signal);
        this.pendingSignals.set(sessionId, pending);
      }
    }
  }

  signalSession(sessionId: string, signal: StreamSignal): boolean {
    return this.engine?.signalSession(sessionId, signal) ?? false;
  }

  clipboard(
    sessionId: string,
    operation: "read" | "write",
    text?: string,
    extras?: NativeClipboardExtras,
  ): Promise<NativeClipboardResult> {
    return (
      this.engine?.clipboard(sessionId, operation, text, extras) ??
      Promise.resolve(denied("STREAM_UNAVAILABLE"))
    );
  }

  updateBitrate(sessionId: string, maxBitrateKbps: number | null): Promise<StreamBitrateResult> {
    return (
      this.engine?.updateBitrate(sessionId, maxBitrateKbps) ??
      Promise.resolve(denied("STREAM_UNAVAILABLE"))
    );
  }

  launchSource(
    sourceId: string,
    document?: StreamResolvedAppLaunchDocument,
  ): Promise<StreamAppLaunchResult> {
    return (
      this.engine?.launchSource(sourceId, document) ?? Promise.resolve(denied("STREAM_UNAVAILABLE"))
    );
  }

  listSources(): StreamSource[] {
    return this.engine?.listSources() ?? [];
  }

  getCapabilities(): StreamHostCapabilities {
    return this.engine?.getCapabilities() ?? { encoders: ["software"], softwareFallback: true };
  }

  openSession(options: StreamOpenOptions & { iceServers?: StreamIceServer[] }): StreamOpenOutcome {
    return this.engine?.openSession(options) ?? denied("STREAM_UNAVAILABLE");
  }

  closeSession(sessionId: string): void {
    this.pendingSignals.delete(sessionId);
    this.engine?.closeSession(sessionId);
  }

  revokeSession(sessionId: string): void {
    this.engine?.revokeSession(sessionId);
  }

  revokeDevice(deviceId: string): void {
    this.engine?.revokeDevice(deviceId);
  }

  getSession(sessionId: string): StreamSessionDescriptor | null {
    return this.engine?.getSession(sessionId) ?? null;
  }

  sessionOwner(sessionId: string): string | null {
    return this.engine?.sessionOwner(sessionId) ?? null;
  }

  sendInput(
    sessionId: string,
    event: StreamInputEvent,
    allowLockedDesktop = false,
  ): StreamInputOutcome {
    return (
      this.engine?.sendInput(sessionId, event, allowLockedDesktop) ?? denied("STREAM_UNAVAILABLE")
    );
  }

  grantDirectInput(sessionId: string, ttlMs: number, allowLockedDesktop = false): void {
    this.engine?.grantDirectInput(sessionId, ttlMs, allowLockedDesktop);
  }

  resizeSession(sessionId: string, size: StreamWindowSizeRequest): Promise<StreamWindowSizeResult> {
    return (
      this.engine?.resizeSession(sessionId, size) ?? Promise.resolve(denied("STREAM_UNAVAILABLE"))
    );
  }
}

function publicSession(
  session: RemoteSession,
  extras?: { pointerSpace?: "screen" | "normalized"; iceServers?: StreamIceServer[] },
): StreamSessionDescriptor {
  return {
    sessionId: session.sessionId,
    ...(session.liveBitrateUpdate ? { liveBitrateUpdate: true as const } : {}),
    sourceId: session.sourceId,
    grant: session.grant,
    ...(session.windowResize === true ? { windowResize: true } : {}),
    ...(session.textInput === true ? { textInput: true } : {}),
    ...(session.directInput ? { directInput: true as const } : {}),
    encoder: session.encoder,
    ...(session.softwareFallback ? { softwareFallback: true } : {}),
    transport: session.transport,
    ...(extras?.pointerSpace !== undefined ? { pointerSpace: extras.pointerSpace } : {}),
    ...(extras?.iceServers !== undefined && extras.iceServers.length > 0
      ? { iceServers: extras.iceServers }
      : {}),
  };
}

function copyIceServers(servers: readonly StreamIceServer[] | undefined): StreamIceServer[] {
  return (servers ?? []).map((server) => copyIceServer(server));
}

function copyIceServer(server: StreamIceServer): StreamIceServer {
  return {
    ...(Array.isArray(server.urls) ? { urls: [...server.urls] } : { urls: server.urls }),
    ...(server.username !== undefined ? { username: server.username } : {}),
    ...(server.credential !== undefined ? { credential: server.credential } : {}),
  };
}

function denied(code: StreamDenialCode): { status: "denied"; code: StreamDenialCode } {
  return { status: "denied", code };
}

function copySource(source: StreamSource): StreamSource {
  const copy: StreamSource = { sourceId: source.sourceId, kind: source.kind, title: source.title };
  if (source.detail !== undefined) copy.detail = source.detail;
  if (source.projectTool !== undefined) copy.projectTool = source.projectTool;
  if (source.projectLaunchTarget !== undefined)
    copy.projectLaunchTarget = source.projectLaunchTarget;
  if (source.projectFileExtensions !== undefined)
    copy.projectFileExtensions = [...source.projectFileExtensions];
  if (source.documentLaunchAvailable !== undefined)
    copy.documentLaunchAvailable = source.documentLaunchAvailable;
  if (source.iconPngDataUrl !== undefined) copy.iconPngDataUrl = source.iconPngDataUrl;
  if (source.available !== undefined) copy.available = source.available;
  if (source.launchAvailable !== undefined) copy.launchAvailable = source.launchAvailable;
  if (source.controlAvailable !== undefined) copy.controlAvailable = source.controlAvailable;
  if (source.windowResize !== undefined) copy.windowResize = source.windowResize;
  return copy;
}
