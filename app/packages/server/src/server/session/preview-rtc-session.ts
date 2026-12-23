import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../workspace-registry.js";
import type { SessionAuthorization } from "../authorization/index.js";
import type { OwnedOperation, SessionDelivery } from "./owned-subscriptions/index.js";
import type { AttestedViewingRoute } from "../../features/remote-routes/remote-access-time/index.js";
import type { NativeMediaEngineBridge } from "../../features/app-development/native-app-preview/index.js";
import type { PreviewRtcSessions } from "../../features/mobile-viewer/client-preview/index.js";
import type { RenderedPreviewEngineBridge } from "../../features/mobile-viewer/client-preview/index.js";

export interface PreviewRtc {
  sessions: PreviewRtcSessions;
  relayAllowed?(): boolean;
  relayConfigured?(): boolean;
  getTurnServers?(): Promise<unknown>;
  rendered?: RenderedPreviewEngineBridge;
  authenticationAvailable?(): boolean;
  nativeMedia?: NativeMediaEngineBridge;
  available(): boolean;
  isConfiguredService(target: { workspaceId: string; scriptName: string }): Promise<boolean>;
}

export interface PreviewRtcSessionOptions {
  rtc: PreviewRtc | null | undefined;
  delivery: SessionDelivery;
  /** The owning Session: the owner source when a request carries no physical source. */
  owner: object;
  isRemote: boolean;
  viewerDesktop: boolean;
  principalId: string | undefined;
  remoteViewingRoute?: (source: object) => AttestedViewingRoute;
  isCleanedUp(): boolean;
  allowsPermission: SessionAuthorization["allowsPermission"];
  workspaceRegistry: WorkspaceRegistry;
  projectRegistry: ProjectRegistry;
  emit(message: SessionOutboundMessage): void;
}

/**
 * Preview RTC engine registration and viewer signalling. Owns the registered engine's delivery
 * operation and registration request id; the operation's release callback clears them.
 */
export class PreviewRtcSession {
  private engineDelivery: OwnedOperation | null = null;
  private engineRegistrationRequestId: string | null = null;
  private readonly viewers = new Map<string, () => void>();

  constructor(private readonly options: PreviewRtcSessionOptions) {}

  dispatch(msg: SessionInboundMessage): Promise<void> | undefined {
    const engineResult = this.dispatchPreviewEngineResultMessage(msg);
    if (engineResult) return engineResult;
    if (!msg.type.startsWith("preview.rtc.")) return undefined;
    const rtc = this.options.rtc;
    if (!rtc) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    if (msg.type === "preview.rtc.engine.register.request")
      return this.handlePreviewRtcEngineRegister(rtc, msg);
    if (msg.type === "preview.rtc.engine.unregister.request")
      return this.handlePreviewRtcEngineUnregister(msg);
    if (msg.type.startsWith("preview.rtc.engine."))
      return this.dispatchPreviewRtcEngineMessage(rtc, msg);
    if (msg.type === "preview.rtc.open.request") return this.handlePreviewRtcOpen(rtc, msg);
    if (msg.type === "preview.rtc.signal.request") return this.handlePreviewRtcSignal(rtc, msg);
    if (msg.type === "preview.rtc.close.request") return this.handlePreviewRtcClose(rtc, msg);
    return undefined;
  }

  /**
   * Engine results reach only the session that registered the engine, so a
   * native response additionally requires owner authority on a local host.
   */
  private dispatchPreviewEngineResultMessage(
    msg: SessionInboundMessage,
  ): Promise<void> | undefined {
    if (msg.type === "preview.render.engine.result") {
      if (
        !this.engineDelivery ||
        this.engineDelivery.source !== this.options.delivery.currentSource
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      this.options.rtc?.rendered?.result(msg);
      return Promise.resolve();
    }
    if (msg.type === "preview.native.engine.response") {
      if (
        !this.engineDelivery ||
        this.engineDelivery.source !== this.options.delivery.currentSource ||
        this.options.isRemote ||
        !this.options.allowsPermission("daemon.manage")
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      this.options.rtc?.nativeMedia?.result(msg);
      return Promise.resolve();
    }
    return undefined;
  }

  private async handlePreviewRtcEngineRegister(
    rtc: PreviewRtc,
    msg: Extract<SessionInboundMessage, { type: "preview.rtc.engine.register.request" }>,
  ): Promise<void> {
    if (this.options.isRemote || !this.options.allowsPermission("daemon.manage"))
      throw new Error("PREVIEW_ACCESS_DENIED");
    await this.engineDelivery?.release();
    let unregister = () => {};
    let unregisterRendered = () => {};
    let unregisterNative = () => {};
    const operation = this.options.delivery.operation(
      (message) =>
        message.type.startsWith("preview.rtc.engine.") ||
        message.type.startsWith("preview.render.engine.") ||
        message.type.startsWith("preview.native.engine."),
      () => {
        unregister();
        unregisterRendered();
        unregisterNative();
        if (this.engineDelivery === operation) {
          this.engineDelivery = null;
          this.engineRegistrationRequestId = null;
        }
      },
    );
    unregister = rtc.sessions.registerEngine({ send: (message) => operation.emit(message) });
    if (rtc.rendered)
      unregisterRendered = rtc.rendered.register(
        (message) => operation.emit(message),
        msg.previewAuthentication === true,
        msg.ideEngine === true,
      );
    if (rtc.nativeMedia)
      unregisterNative = rtc.nativeMedia.register((message) => operation.emit(message));
    this.engineDelivery = operation;
    this.engineRegistrationRequestId = msg.requestId;
    this.options.emit({
      type: "preview.rtc.engine.register.response",
      payload: { requestId: msg.requestId, registered: true },
    });
  }

  private handlePreviewRtcEngineUnregister(
    msg: Extract<SessionInboundMessage, { type: "preview.rtc.engine.unregister.request" }>,
  ): Promise<void> {
    if (
      this.options.isRemote ||
      !this.options.allowsPermission("daemon.manage") ||
      !this.engineDelivery ||
      this.engineRegistrationRequestId !== msg.requestId ||
      this.engineDelivery.source !== this.options.delivery.currentSource
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    return this.engineDelivery.release();
  }

  /** Host-side engine traffic for the session that owns the registered engine. */
  private dispatchPreviewRtcEngineMessage(
    rtc: PreviewRtc,
    msg: SessionInboundMessage,
  ): Promise<void> | undefined {
    if (!this.engineDelivery || this.engineDelivery.source !== this.options.delivery.currentSource)
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (msg.type === "preview.rtc.engine.open.response") {
      rtc.sessions.engineOpened(msg.payload.sessionId, msg.payload.ready);
      return Promise.resolve();
    }
    if (msg.type === "preview.rtc.engine.ended") {
      rtc.sessions.engineEnded(msg.payload.sessionId);
      return Promise.resolve();
    }
    if (msg.type === "preview.rtc.engine.signal")
      return rtc.sessions.engineSignal(msg.payload.sessionId, msg.payload.signal);
    return Promise.resolve();
  }

  private async handlePreviewRtcOpen(
    rtc: PreviewRtc,
    msg: Extract<SessionInboundMessage, { type: "preview.rtc.open.request" }>,
  ): Promise<void> {
    const principalId = this.options.principalId;
    const source = this.options.delivery.currentSource;
    const sourceSignal = this.options.delivery.requestSignal;
    const authorized = async () => {
      if (
        !principalId ||
        !source ||
        sourceSignal.aborted ||
        this.options.isCleanedUp() ||
        !this.options.isRemote ||
        this.options.viewerDesktop ||
        !this.options.allowsPermission("workspace.read") ||
        !this.options.allowsPermission("workspace.write")
      )
        return false;
      const workspace = await this.options.workspaceRegistry.get(msg.target.workspaceId);
      if (!workspace || workspace.archivedAt) return false;
      if (workspace.projectId) {
        const project = await this.options.projectRegistry.get(workspace.projectId);
        if (!project || project.archivedAt) return false;
      }
      return rtc.isConfiguredService(msg.target);
    };
    let active: OwnedOperation | null = null;
    const pending: Array<import("@getpaseo/protocol/preview-rtc").PreviewRtcSignal> = [];
    let resultSessionId: string | null = null;
    let ended = false;
    const result = await rtc.sessions.open({
      principalId: principalId ?? "",
      ownerSource: source ?? this.options.owner,
      attestedRoute: source ? (this.options.remoteViewingRoute?.(source) ?? "unknown") : "unknown",
      target: msg.target,
      transport: msg.transport,
      relayAllowed: rtc.relayAllowed,
      getTurnServers: rtc.getTurnServers,
      authorized,
      deliver: (signal) => {
        if (active && resultSessionId)
          active.emit({
            type: "preview.rtc.signal",
            payload: { sessionId: resultSessionId, signal },
          });
        else if (pending.length < 32) pending.push(signal);
      },
      ended: () => {
        ended = true;
        if (active && resultSessionId) {
          active.emit({ type: "preview.rtc.ended", payload: { sessionId: resultSessionId } });
          void active.release();
        }
      },
    });
    resultSessionId = result.status === "opened" ? result.sessionId : null;
    if (result.status === "opened" && !ended) {
      const operation = this.options.delivery.operation(
        (message) =>
          (message.type === "preview.rtc.signal" || message.type === "preview.rtc.ended") &&
          message.payload.sessionId === result.sessionId,
        () => {
          this.viewers.delete(result.sessionId);
          rtc.sessions.closeForViewer(principalId ?? "", source, result.sessionId);
        },
      );
      active = operation;
      this.viewers.set(result.sessionId, () => {
        void operation.release();
      });
    }
    this.options.emit({
      type: "preview.rtc.open.response",
      payload: { requestId: msg.requestId, result },
    });
    if (resultSessionId)
      for (const signal of pending)
        active?.emit({
          type: "preview.rtc.signal",
          payload: { sessionId: resultSessionId, signal },
        });
  }

  private handlePreviewRtcSignal(
    rtc: PreviewRtc,
    msg: Extract<SessionInboundMessage, { type: "preview.rtc.signal.request" }>,
  ): Promise<void> {
    return rtc.sessions
      .viewerSignal(
        this.options.principalId ?? "",
        this.options.delivery.currentSource,
        msg.sessionId,
        msg.signal,
      )
      .then((accepted) => {
        this.options.emit({
          type: "preview.rtc.signal.response",
          payload: { requestId: msg.requestId, accepted },
        });
        return undefined;
      });
  }

  private handlePreviewRtcClose(
    rtc: PreviewRtc,
    msg: Extract<SessionInboundMessage, { type: "preview.rtc.close.request" }>,
  ): Promise<void> {
    const closed = rtc.sessions.closeForViewer(
      this.options.principalId ?? "",
      this.options.delivery.currentSource,
      msg.sessionId,
    );
    if (closed) this.viewers.get(msg.sessionId)?.();
    this.options.emit({
      type: "preview.rtc.close.response",
      payload: { requestId: msg.requestId, closed },
    });
    return Promise.resolve();
  }
}
