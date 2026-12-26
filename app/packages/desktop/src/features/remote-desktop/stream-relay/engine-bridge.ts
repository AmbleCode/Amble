import type {
  StreamIceServer,
  StreamResolvedAppLaunchDocument,
  StreamSignal,
} from "@getpaseo/protocol/remote-desktop";
import type {
  StreamVirtualDisplayCapability,
  StreamVirtualDisplayCreateResult,
  StreamVirtualDisplaySelection,
  StreamVirtualDisplayRemoveResult,
} from "@getpaseo/protocol/whole-desktop";
import type {
  StreamEngineDaemonMessage,
  StreamEngineEndedMessage,
  StreamEngineHostMessage,
  StreamEngineInputLease,
  StreamEngineInputRequest,
  StreamEngineResizeRequest,
  StreamEngineInputResponse,
  StreamEngineOpenRequest,
  StreamEngineOpenResponse,
  StreamEngineRegisterRequest,
  StreamEngineSignalMessage,
  StreamEngineVirtualCreateRequest,
  StreamEngineVirtualRemoveRequest,
} from "@getpaseo/protocol/stream-engine";

/**
 * Desktop-side bridge client (bridge option (a)).
 *
 * The desktop registers the host engine over an authenticated local owner
 * session, then answers daemon commands by running them against the local
 * `DesktopStreamEngine`. This module is only the protocol glue: it owns no
 * Electron APIs, so the renderer/preload wiring stays replaceable and the glue
 * is unit-testable. `EngineCommandSink` is implemented in the Electron main
 * process, where capture and input live.
 */

export type EngineBridgeOutbound = StreamEngineHostMessage;

export type EngineBridgeInbound = StreamEngineDaemonMessage;

export interface EngineBridgeSession {
  send(message: EngineBridgeOutbound): void;
  onMessage(listener: (message: EngineBridgeInbound) => void): () => void;
}

type AgentDesktopCommand =
  | import("@getpaseo/protocol/stream-engine").StreamEngineSnapshotRequest
  | import("@getpaseo/protocol/stream-engine").StreamEngineAgentInputRequest;

const isAgentDesktopCommand = (message: EngineBridgeInbound): message is AgentDesktopCommand =>
  message.type === "stream.engine.snapshot.request" ||
  message.type === "stream.engine.agent-input.request";

type HostSettingCommand =
  | import("@getpaseo/protocol/stream-engine").StreamEngineBitrateRequest
  | import("@getpaseo/protocol/stream-engine").StreamEnginePrivacyCurtainRequest;

const isHostSettingCommand = (message: EngineBridgeInbound): message is HostSettingCommand =>
  message.type === "stream.engine.bitrate.request" ||
  message.type === "stream.engine.privacy-curtain.request";

/** Runs daemon commands against the local engine. Owns daemon-id mapping. */
export interface EngineCommandSink {
  /** COMPAT(privacyCurtain): present only on a host that can hide its own screen. */
  privacyCurtain?(
    input: import("@getpaseo/protocol/stream-engine").StreamEnginePrivacyCurtainRequest,
  ): Promise<import("@getpaseo/protocol/whole-desktop").StreamDesktopPrivacyCurtainResult>;
  updateBitrate?(
    input: import("@getpaseo/protocol/stream-engine").StreamEngineBitrateRequest,
  ): Promise<import("@getpaseo/protocol/remote-desktop").StreamBitrateResult>;
  open(input: StreamEngineOpenRequest): Promise<StreamEngineOpenResponse["payload"]["result"]>;
  stop(sessionId: string): void;
  clipboard?(
    input: import("@getpaseo/protocol/stream-engine").StreamEngineClipboardRequest,
  ): Promise<import("@getpaseo/protocol/whole-desktop").NativeClipboardResult>;
  agentInput?(
    input: import("@getpaseo/protocol/stream-engine").StreamEngineAgentInputRequest,
  ): Promise<import("@getpaseo/protocol/whole-desktop").NativeAgentInputResult>;
  snapshot?(
    input: import("@getpaseo/protocol/stream-engine").StreamEngineSnapshotRequest,
  ): Promise<import("@getpaseo/protocol/whole-desktop").NativeSnapshotResult>;
  input(input: StreamEngineInputRequest): Promise<{
    status: "accepted" | "denied";
    code?: StreamEngineInputResponse["payload"]["code"];
  }>;
  /** Routes one viewer signal; false when the session is unknown or gone. */
  signal(input: StreamEngineSignalMessage): boolean;
  /** The daemon's answer about a session's authority for direct input. */
  inputLease?(input: StreamEngineInputLease): void;
  resize?(
    input: StreamEngineResizeRequest,
  ): Promise<import("@getpaseo/protocol/remote-desktop").StreamWindowSizeResult>;
}

export interface EngineVirtualDisplayCommands {
  create(mode: StreamVirtualDisplaySelection): Promise<StreamVirtualDisplayCreateResult>;
  remove(screenId: string): Promise<StreamVirtualDisplayRemoveResult>;
}

export interface EngineRegistration {
  sources: StreamEngineRegisterRequest["sources"];
  desktopScreens?: StreamEngineRegisterRequest["desktopScreens"];
  virtualDisplay?: StreamVirtualDisplayCapability;
  capabilities: StreamEngineRegisterRequest["capabilities"];
  /** COMPAT(streamIce): added 2026-09-21; published with opened sessions. */
  iceServers?: readonly StreamIceServer[];
}

export class StreamEngineBridge {
  private generation = 0;
  private unsubscribe: (() => void) | null = null;
  private nextRequest = 1;
  private readonly registrations = new Map<string, (registered: boolean) => void>();

  constructor(
    private readonly session: EngineBridgeSession,
    private readonly engine: EngineCommandSink,
    private readonly virtualDisplay?: EngineVirtualDisplayCommands,
    private readonly launchSource?: (
      sourceId: string,
      document?: StreamResolvedAppLaunchDocument,
      isCurrent?: () => boolean,
    ) => Promise<import("@getpaseo/protocol/remote-desktop").StreamAppLaunchResult>,
  ) {}

  /** Registers the engine and starts answering daemon commands. */
  start(registration: EngineRegistration): void {
    if (this.unsubscribe) return;
    this.generation += 1;
    this.unsubscribe = this.session.onMessage((message) => {
      void this.handle(message).catch(() => undefined);
    });
    this.session.send(this.registrationMessage(registration));
  }

  /** Re-announces the source registry (apps added, removed or relabeled). */
  updateRegistration(registration: EngineRegistration): void {
    this.session.send(this.registrationMessage(registration));
  }

  /** A newly created OS display is not advertised as usable until the daemon ACKs it. */
  updateRegistrationAndWait(registration: EngineRegistration): Promise<boolean> {
    if (!this.unsubscribe) return Promise.resolve(false);
    const request = this.registrationMessage(registration);
    return new Promise((resolve) => {
      let settled = false;
      const detach = () => {
        clearTimeout(timer);
        this.registrations.delete(request.requestId);
      };
      // One owner settles this request: the daemon ACK, the deadline, a failed
      // send, or stop(). Every other path is a no-op.
      const settle = (registered: boolean) => {
        if (settled) return;
        settled = true;
        detach();
        resolve(registered);
      };
      const timer = setTimeout(() => settle(false), 5_000);
      timer.unref?.();
      this.registrations.set(request.requestId, settle);
      try {
        this.session.send(request);
      } catch {
        settle(false);
      }
    });
  }

  private registrationMessage(registration: EngineRegistration): StreamEngineRegisterRequest {
    return {
      type: "stream.engine.register.request",
      requestId: this.requestId(),
      sources: registration.sources,
      ...(registration.desktopScreens !== undefined
        ? { desktopScreens: registration.desktopScreens }
        : {}),
      ...(registration.virtualDisplay !== undefined
        ? { virtualDisplay: registration.virtualDisplay }
        : {}),
      capabilities: registration.capabilities,
      ...(registration.iceServers !== undefined
        ? { iceServers: [...registration.iceServers] }
        : {}),
    };
  }

  /** Reports a capture that ended on its own. */
  reportEnded(sessionId: string, reason: StreamEngineEndedMessage["payload"]["reason"]): void {
    this.session.send({ type: "stream.engine.ended", payload: { sessionId, reason } });
  }

  /** Reports one host WebRTC signal (offer, ICE candidate) for a session. */
  reportSignal(sessionId: string, signal: StreamSignal): void {
    this.session.send({ type: "stream.engine.signal", payload: { sessionId, signal } });
  }

  stop(): void {
    // A daemon that is gone can no longer renew or lift a cover: the screen shows again now.
    void this.engine
      .privacyCurtain?.({
        type: "stream.engine.privacy-curtain.request",
        requestId: "bridge-stop",
        action: "release",
      })
      .catch(() => undefined);
    this.generation += 1;
    this.unsubscribe?.();
    this.unsubscribe = null;
    for (const settle of this.registrations.values()) settle(false);
    this.registrations.clear();
  }

  /** Handles the messages the engine takes for one session and never answers. */
  private forwardToSession(message: EngineBridgeInbound): boolean {
    if (message.type === "stream.engine.stop") this.engine.stop(message.payload.sessionId);
    else if (message.type === "stream.engine.signal") this.engine.signal(message);
    else if (message.type === "stream.engine.input.lease") this.engine.inputLease?.(message);
    else return false;
    return true;
  }

  private async handle(message: EngineBridgeInbound): Promise<void> {
    if (message.type === "stream.engine.register.response") {
      const settle = this.registrations.get(message.payload.requestId);
      this.registrations.delete(message.payload.requestId);
      settle?.(message.payload.registered);
      return;
    }
    if (message.type === "stream.engine.virtual.create.request") {
      await this.handleVirtualCreate(message);
      return;
    }
    if (message.type === "stream.engine.virtual.remove.request") {
      await this.handleVirtualRemove(message);
      return;
    }
    if (message.type === "stream.engine.launch.request") {
      const generation = this.generation;
      const isCurrent = () => this.unsubscribe !== null && this.generation === generation;
      const result = (await this.launchSource?.(
        message.sourceId,
        message.resolvedDocument,
        isCurrent,
      ).catch(() => ({
        status: "denied" as const,
        code: "STREAM_UNAVAILABLE" as const,
      }))) ?? { status: "denied" as const, code: "STREAM_UNAVAILABLE" as const };
      if (isCurrent())
        this.session.send({
          type: "stream.engine.launch.response",
          payload: { requestId: message.requestId, result },
        });
      return;
    }
    if (message.type === "stream.engine.clipboard.request") {
      await this.handleClipboard(message);
      return;
    }
    if (isAgentDesktopCommand(message)) {
      await this.handleAgentDesktop(message);
      return;
    }
    if (isHostSettingCommand(message)) {
      await this.handleHostSetting(message);
      return;
    }
    if (message.type === "stream.engine.open.request") {
      const result = await this.engine.open(message);
      this.session.send({
        type: "stream.engine.open.response",
        payload: { requestId: message.requestId, sessionId: message.sessionId, result },
      });
      return;
    }
    if (this.forwardToSession(message)) return;
    if (message.type === "stream.engine.input.request") {
      const outcome = await this.engine.input(message);
      this.session.send({
        type: "stream.engine.input.response",
        payload: {
          requestId: message.requestId,
          sessionId: message.sessionId,
          status: outcome.status,
          ...(outcome.code !== undefined ? { code: outcome.code } : {}),
        },
      });
    }
    if (message.type === "stream.engine.resize.request") {
      let result: import("@getpaseo/protocol/remote-desktop").StreamWindowSizeResult = {
        status: "denied",
        code: "STREAM_RESIZE_UNSUPPORTED",
      };
      try {
        if (this.engine.resize) result = await this.engine.resize(message);
      } catch {
        result = { status: "denied", code: "STREAM_RESIZE_FAILED" };
      }
      if (this.unsubscribe)
        this.session.send({
          type: "stream.engine.resize.response",
          payload: { requestId: message.requestId, sessionId: message.sessionId, result },
        });
    }
  }

  private handleHostSetting(message: HostSettingCommand): Promise<void> {
    return message.type === "stream.engine.bitrate.request"
      ? this.handleBitrate(message)
      : this.handlePrivacyCurtain(message);
  }

  private async handlePrivacyCurtain(
    message: import("@getpaseo/protocol/stream-engine").StreamEnginePrivacyCurtainRequest,
  ): Promise<void> {
    const generation = this.generation;
    const result = (await this.engine.privacyCurtain?.(message).catch(() => ({
      status: "denied" as const,
      code: "STREAM_UNAVAILABLE" as const,
      reason: "unknown" as const,
    }))) ?? {
      status: "denied" as const,
      code: "STREAM_UNAVAILABLE" as const,
      reason: "unsupported" as const,
    };
    if (this.unsubscribe && generation === this.generation)
      this.session.send({
        type: "stream.engine.privacy-curtain.response",
        payload: { requestId: message.requestId, result },
      });
  }

  private async handleBitrate(
    message: import("@getpaseo/protocol/stream-engine").StreamEngineBitrateRequest,
  ): Promise<void> {
    const generation = this.generation;
    const result = (await this.engine.updateBitrate?.(message).catch(() => ({
      status: "denied" as const,
      code: "STREAM_UNAVAILABLE" as const,
      reason: "unknown" as const,
    }))) ?? {
      status: "denied" as const,
      code: "STREAM_UNAVAILABLE" as const,
      reason: "unsupported" as const,
    };
    if (this.unsubscribe && generation === this.generation)
      this.session.send({
        type: "stream.engine.bitrate.response",
        payload: { requestId: message.requestId, sessionId: message.sessionId, result },
      });
  }

  /** The two commands of an agent's screen session: one still frame, or one action. */
  private handleAgentDesktop(message: AgentDesktopCommand): Promise<void> {
    return message.type === "stream.engine.snapshot.request"
      ? this.handleSnapshot(message)
      : this.handleAgentInput(message);
  }

  private async handleAgentInput(
    message: import("@getpaseo/protocol/stream-engine").StreamEngineAgentInputRequest,
  ): Promise<void> {
    const generation = this.generation;
    const result = (await this.engine
      .agentInput?.(message)
      .catch(() => ({ status: "unavailable" as const, reason: "failed" as const }))) ?? {
      status: "unavailable" as const,
      reason: "unsupported" as const,
    };
    if (this.unsubscribe && generation === this.generation)
      this.session.send({
        type: "stream.engine.agent-input.response",
        payload: { requestId: message.requestId, sourceId: message.sourceId, result },
      });
  }

  private async handleSnapshot(
    message: import("@getpaseo/protocol/stream-engine").StreamEngineSnapshotRequest,
  ): Promise<void> {
    const generation = this.generation;
    const result = (await this.engine
      .snapshot?.(message)
      .catch(() => ({ status: "unavailable" as const, reason: "failed" as const }))) ?? {
      status: "denied" as const,
      code: "STREAM_UNAVAILABLE" as const,
    };
    // A reply for a bridge that has since reconnected is dropped rather than sent to the new session.
    if (this.unsubscribe && generation === this.generation)
      this.session.send({
        type: "stream.engine.snapshot.response",
        payload: { requestId: message.requestId, sourceId: message.sourceId, result },
      });
  }

  private async handleClipboard(
    message: import("@getpaseo/protocol/stream-engine").StreamEngineClipboardRequest,
  ): Promise<void> {
    const generation = this.generation;
    const result = (await this.engine
      .clipboard?.(message)
      .catch(() => ({ status: "denied" as const, code: "STREAM_UNAVAILABLE" as const }))) ?? {
      status: "denied" as const,
      code: "STREAM_UNAVAILABLE" as const,
    };
    if (this.unsubscribe && generation === this.generation)
      this.session.send({
        type: "stream.engine.clipboard.response",
        payload: { requestId: message.requestId, sessionId: message.sessionId, result },
      });
  }

  private async handleVirtualCreate(message: StreamEngineVirtualCreateRequest): Promise<void> {
    let result: StreamVirtualDisplayCreateResult = {
      status: "denied",
      code: "STREAM_UNAVAILABLE",
      reason: "not-ready",
    };
    if (this.virtualDisplay) {
      try {
        result = await this.virtualDisplay.create(message.mode);
      } catch {
        result = { status: "denied", code: "STREAM_UNAVAILABLE", reason: "create-failed" };
      }
    }
    this.session.send({
      type: "stream.engine.virtual.create.response",
      payload: { requestId: message.requestId, result },
    });
  }

  private async handleVirtualRemove(message: StreamEngineVirtualRemoveRequest): Promise<void> {
    let result: StreamVirtualDisplayRemoveResult = {
      status: "denied",
      code: "STREAM_UNAVAILABLE",
      reason: "not-ready",
    };
    if (this.virtualDisplay) {
      try {
        result = await this.virtualDisplay.remove(message.screenId);
      } catch {
        result = { status: "denied", code: "STREAM_UNAVAILABLE", reason: "create-failed" };
      }
    }
    this.session.send({
      type: "stream.engine.virtual.remove.response",
      payload: { requestId: message.requestId, result },
    });
  }

  private requestId(): string {
    return `engine-register-${this.nextRequest++}`;
  }
}
