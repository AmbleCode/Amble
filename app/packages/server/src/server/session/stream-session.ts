import type { StreamDenialCode } from "@getpaseo/protocol/remote-desktop";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import type { DaemonConfigStore } from "../daemon-config-store.js";
import type { ProjectRegistry } from "../workspace-registry.js";
import type { OwnedOperation, SessionDelivery } from "./owned-subscriptions/index.js";
import { readHostAppsCatalog } from "../../features/remote-desktop/host-apps/index.js";
import { registerProjectToolApp } from "../../features/app-development/project-tools/index.js";
import { freeRelayRefused } from "../../features/remote-routes/remote-access-time/index.js";
import type { RemoteAccessTime } from "../../features/remote-routes/remote-access-time/index.js";
import type { StreamControlPlane } from "../../features/remote-desktop/stream-relay/index.js";
import { RemoteStreamEngine } from "../../features/remote-desktop/stream-relay/index.js";
import type { StreamEngineRegistry } from "../../features/remote-desktop/stream-relay/index.js";

export function deniedStream(code: StreamDenialCode): { status: "denied"; code: StreamDenialCode } {
  return { status: "denied", code };
}

export interface StreamSessionOptions {
  controlPlane: StreamControlPlane | null | undefined;
  engineRegistry: StreamEngineRegistry | null | undefined;
  delivery: SessionDelivery;
  isRemote: boolean;
  principalId: string | undefined;
  remoteAccessTime: Pick<RemoteAccessTime, "open"> | undefined;
  desktopRelayAllowed: ((source: object) => boolean) | undefined;
  desktopIsRemote: ((source: object) => boolean) | undefined;
  desktopTimeMetered: ((source: object) => boolean) | undefined;
  projectRegistry: ProjectRegistry;
  daemonConfigStore: DaemonConfigStore;
  isCleanedUp(): boolean;
  projectToolRegistrationAllowed(): boolean;
  /** The whole-desktop controller learns that its stream engine is gone. */
  engineLost(): void;
  emit(message: SessionOutboundMessage): void;
}

/**
 * Local-owner stream engine registration and the app-stream control plane. Owns the registered
 * engine, its delivery operation and the viewer signal bindings; `dispose` is the cleanup step.
 */
export class StreamSession {
  private engine: RemoteStreamEngine | null = null;
  private engineDelivery: OwnedOperation | null = null;
  private readonly viewerUnsubscribes = new Map<string, () => void>();

  constructor(private readonly options: StreamSessionOptions) {}

  dispatch(msg: SessionInboundMessage): Promise<void> | undefined {
    return this.dispatchStreamEngineMessage(msg) ?? this.dispatchAppStreamMessage(msg);
  }

  dispose(): void {
    for (const sessionId of Array.from(this.viewerUnsubscribes.keys())) {
      this.releaseStreamViewer(sessionId);
    }
    if (this.engine) {
      this.options.engineRegistry?.deactivate(this.engine);
      this.engine = null;
    }
  }

  // eslint-disable-next-line complexity -- moved unchanged from Session; the engine message ladder.
  private dispatchStreamEngineMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (!msg.type.startsWith("stream.engine.")) return undefined;
    if (msg.type === "stream.engine.register.request") return this.registerStreamEngine(msg);
    if (!this.isCurrentStreamEngineSource()) throw new Error("STREAM_ACCESS_DENIED");
    if (msg.type === "stream.engine.open.response") {
      this.engine?.handleOpenResponse(msg);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.ended") {
      this.engine?.handleEnded(msg);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.input.response") return Promise.resolve();
    if (msg.type === "stream.engine.launch.response") {
      this.engine?.handleLaunchResponse(msg);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.clipboard.response") {
      this.engine?.handleClipboardResponse(msg);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.agent-input.response") {
      this.engine?.handleAgentInputResponse(msg);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.agent-input.held") {
      this.engine?.agentInputHeld?.(msg.payload.sourceId, msg.payload.stop === true);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.snapshot.response") {
      this.engine?.handleSnapshotResponse(msg);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.bitrate.response") {
      return this.handleStreamEngineBitrateResponse(msg);
    }
    if (msg.type === "stream.engine.resize.response") {
      this.engine?.handleResizeResponse(msg);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.virtual.create.response") {
      this.engine?.handleVirtualCreateResponse(msg);
      return Promise.resolve();
    }
    if (msg.type === "stream.engine.virtual.remove.response") {
      this.engine?.handleVirtualRemoveResponse(msg);
      return Promise.resolve();
    }
    return this.dispatchStreamEngineSignal(msg);
  }

  private isCurrentStreamEngineSource(): boolean {
    return Boolean(
      this.engineDelivery && this.engineDelivery.source === this.options.delivery.currentSource,
    );
  }

  private handleStreamEngineBitrateResponse(
    msg: Extract<SessionInboundMessage, { type: "stream.engine.bitrate.response" }>,
  ): Promise<void> {
    this.engine?.handleBitrateResponse(msg);
    return Promise.resolve();
  }

  private dispatchStreamEngineSignal(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "stream.engine.signal") {
      // The registering desktop's own session relays host signals; route them
      // to the viewer that opened the session, never back to the engine.
      if (this.engine?.getSession(msg.payload.sessionId)) {
        this.options.engineRegistry?.deliverSignal(msg.payload.sessionId, msg.payload.signal);
      }
      return Promise.resolve();
    }
    return undefined;
  }

  private dispatchAppStreamMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "project.tools.register.request") {
      const signal = this.options.delivery.requestSignal;
      return registerProjectToolApp(msg, {
        allowed: () => !signal?.aborted && this.options.projectToolRegistrationAllowed(),
        getProject: (id) => this.options.projectRegistry.get(id),
        listApps: readHostAppsCatalog,
        getConfig: () => this.options.daemonConfigStore.get(),
        patchConfig: (patch) => this.options.daemonConfigStore.patch(patch),
      }).then((result) =>
        this.options.emit({
          type: "project.tools.register.response",
          payload: { requestId: msg.requestId, ...result },
        }),
      );
    }
    if (msg.type === "stream.apps.launch.request") {
      return (async () => {
        let result;
        try {
          if (!this.options.controlPlane) result = deniedStream("STREAM_UNAVAILABLE");
          else
            result = await this.options.controlPlane.launch(this.options.principalId, msg.sourceId);
        } catch {
          result = deniedStream("STREAM_ACCESS_DENIED");
        }
        this.options.emit({
          type: "stream.apps.launch.response",
          payload: { requestId: msg.requestId, result },
        });
      })();
    }
    if (msg.type === "stream.apps.list.request") {
      if (!this.options.controlPlane) throw new Error("STREAM_UNAVAILABLE");
      const descriptor = this.options.controlPlane.list(this.options.principalId);
      this.options.emit({
        type: "stream.apps.list.response",
        payload: { requestId: msg.requestId, ...descriptor },
      });
      return Promise.resolve();
    }
    if (msg.type === "stream.session.open.request") return this.openAppStreamSession(msg);
    if (msg.type === "stream.session.stop.request") {
      const result = this.options.controlPlane
        ? this.options.controlPlane.stop(this.options.principalId, msg.sessionId)
        : deniedStream("STREAM_UNAVAILABLE");
      if (result.status === "stopped") this.releaseStreamViewer(msg.sessionId);
      this.options.emit({
        type: "stream.session.stop.response",
        payload: { requestId: msg.requestId, result },
      });
      return Promise.resolve();
    }
    if (msg.type === "stream.session.input.request") {
      const result = this.options.controlPlane
        ? this.options.controlPlane.input(this.options.principalId, msg.sessionId, msg.event)
        : deniedStream("STREAM_UNAVAILABLE");
      this.options.emit({
        type: "stream.session.input.response",
        payload: { requestId: msg.requestId, result },
      });
      return Promise.resolve();
    }
    if (msg.type === "stream.session.resize.request") {
      const requestSignal = this.options.delivery.requestSignal;
      return (async () => {
        const result = this.options.controlPlane
          ? await this.options.controlPlane.resize(
              this.options.principalId,
              msg.sessionId,
              msg.size,
            )
          : deniedStream("STREAM_UNAVAILABLE");
        if (!requestSignal.aborted && !this.options.isCleanedUp())
          this.options.emit({
            type: "stream.session.resize.response",
            payload: { requestId: msg.requestId, result },
          });
      })();
    }
    if (msg.type === "stream.session.signal.request") {
      const accepted =
        this.options.controlPlane?.signal(this.options.principalId, msg.sessionId, msg.signal) ??
        false;
      this.options.emit({
        type: "stream.session.signal.response",
        payload: { requestId: msg.requestId, accepted },
      });
      return Promise.resolve();
    }
    return undefined;
  }

  private async openAppStreamSession(
    msg: Extract<SessionInboundMessage, { type: "stream.session.open.request" }>,
  ): Promise<void> {
    if (
      freeRelayRefused(
        this.options.delivery.currentSource,
        this.options.desktopIsRemote,
        this.options.desktopRelayAllowed,
      )
    ) {
      this.options.emit({
        type: "stream.session.open.response",
        payload: { requestId: msg.requestId, result: deniedStream("STREAM_ACCESS_DENIED") },
      });
      return Promise.resolve();
    }
    const result = this.options.controlPlane
      ? this.options.controlPlane.open({
          deviceId: this.options.principalId,
          sourceId: msg.sourceId,
          grant: msg.grant,
          ...(msg.requestedEncoder !== undefined ? { requestedEncoder: msg.requestedEncoder } : {}),
          ...(msg.maxWidth !== undefined ? { maxWidth: msg.maxWidth } : {}),
          ...(msg.maxHeight !== undefined ? { maxHeight: msg.maxHeight } : {}),
          ...(msg.maxBitrateKbps !== undefined ? { maxBitrateKbps: msg.maxBitrateKbps } : {}),
          ...(msg.maxFrameRate !== undefined ? { maxFrameRate: msg.maxFrameRate } : {}),
        })
      : deniedStream("STREAM_UNAVAILABLE");
    if (result.status === "opened") {
      const sessionId = result.sessionId;
      let remoteTime:
        | import("../../features/remote-routes/remote-access-time/index.js").RemoteTimeReservation
        | undefined;
      if (
        this.options.desktopTimeMetered?.(this.options.delivery.currentSource!) !== false &&
        this.options.remoteAccessTime
      ) {
        try {
          remoteTime = await this.options.remoteAccessTime.open(
            this.options.delivery.requestSignal,
            () => {
              this.options.controlPlane?.stop(this.options.principalId, sessionId);
              this.releaseStreamViewer(sessionId);
            },
          );
          if (!remoteTime.allowed()) throw new Error("STREAM_ACCESS_DENIED");
        } catch {
          remoteTime?.release();
          this.options.controlPlane?.stop(this.options.principalId, sessionId);
          this.options.emit({
            type: "stream.session.open.response",
            payload: { requestId: msg.requestId, result: deniedStream("STREAM_ACCESS_DENIED") },
          });
          return;
        }
      }
      this.bindStreamViewer(sessionId, remoteTime);
    }
    this.options.emit({
      type: "stream.session.open.response",
      payload: { requestId: msg.requestId, result },
    });
    return Promise.resolve();
  }

  /**
   * Binds this viewer session as the signal recipient for a stream it opened.
   * Engine signals then emit here; nothing else in the daemon can reach it.
   */
  private bindStreamViewer(
    sessionId: string,
    remoteTime?: import("../../features/remote-routes/remote-access-time/index.js").RemoteTimeReservation,
  ): void {
    this.releaseStreamViewer(sessionId);
    const operation = this.options.delivery.operation(
      (message) =>
        message.type === "stream.session.signal" && message.payload.sessionId === sessionId,
      () => {
        unsubscribe?.();
        remoteTime?.release();
        this.viewerUnsubscribes.delete(sessionId);
        this.options.controlPlane?.stop(this.options.principalId, sessionId);
      },
    );
    const unsubscribe = this.options.engineRegistry?.bindViewer(sessionId, (signal) =>
      operation.emit({ type: "stream.session.signal", payload: { sessionId, signal } }),
    );
    this.viewerUnsubscribes.set(sessionId, () => {
      void operation.release();
    });
  }

  private releaseStreamViewer(sessionId: string): void {
    this.viewerUnsubscribes.get(sessionId)?.();
    this.viewerUnsubscribes.delete(sessionId);
  }

  /**
   * Local-owner-only engine registration (bridge option (a)). A paired remote
   * client can never register an engine, and the daemon exposes no fallback:
   * without a registry or with a remote session the request is refused.
   */
  private async registerStreamEngine(
    msg: Extract<SessionInboundMessage, { type: "stream.engine.register.request" }>,
  ): Promise<void> {
    if (this.options.isRemote || !this.options.engineRegistry)
      throw new Error("STREAM_ACCESS_DENIED");
    if (this.engineDelivery?.source !== this.options.delivery.currentSource) {
      await this.engineDelivery?.release();
    }
    const registration = {
      sources: msg.sources,
      ...(msg.desktopScreens !== undefined ? { desktopScreens: msg.desktopScreens } : {}),
      ...(msg.virtualDisplay !== undefined ? { virtualDisplay: msg.virtualDisplay } : {}),
      capabilities: msg.capabilities,
      ...(msg.iceServers !== undefined ? { iceServers: msg.iceServers } : {}),
    };
    if (this.engine) {
      this.engine.updateRegistration(registration);
    } else {
      const operation = this.options.delivery.operation(
        (message) => message.type.startsWith("stream.engine."),
        () => {
          this.options.engineRegistry?.deactivate(engine);
          this.options.engineLost();
          if (this.engine === engine) {
            this.engine = null;
            this.engineDelivery = null;
          }
        },
      );
      const engine = new RemoteStreamEngine(registration, {
        send: (message) => {
          operation.emit(message);
        },
      });
      this.engine = engine;
      this.engineDelivery = operation;
      this.options.engineRegistry.activate(engine);
    }
    this.options.emit({
      type: "stream.engine.register.response",
      payload: { requestId: msg.requestId, registered: true },
    });
    return Promise.resolve();
  }
}
