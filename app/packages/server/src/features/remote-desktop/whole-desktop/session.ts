import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type {
  SessionDelivery,
  OwnedOperation,
} from "../../../server/session/owned-subscriptions/index.js";
import { handleAgentDesktopRequest } from "../agent-remote-desktop/index.js";
import type { WholeDesktopService } from "./service.js";

/** The existing source-owned delivery cancels capture on the actual socket's detach. */
export class DesktopSessionController {
  private readonly sessions = new Map<string, { source: object; operation: OwnedOperation }>();
  private virtualLeaseOperation: OwnedOperation | null = null;
  constructor(
    private readonly dependencies: {
      service?: WholeDesktopService | null;
      delivery: SessionDelivery;
      kind: "owner" | "viewer";
      allowed(): boolean;
      controlAllowed?(): boolean;
      /** Whether this device holds the control grant right now, read again for every input. */
      controlPermitted?(): boolean;
      nativeAllowed?(): boolean;
      nativeInputAllowed?(): boolean;
      /** Whether this connection may send native input messages right now. */
      inputPermitted?(): boolean;
      /** Host-verified relay entitlement for this physical socket. */
      relayAllowed?(source: object): boolean;
      isRemote?(source: object): boolean;
      canConfigure(): boolean;
      /** This connection's device id, recorded when an Owner decides an agent session. */
      deviceId?: string;
      reply(message: SessionOutboundMessage): void;
    },
  ) {}
  dispatch(message: SessionInboundMessage): Promise<void> | undefined {
    if (!message.type.startsWith("stream.desktop.")) return;
    if (message.type === "stream.desktop.agent.request") return this.handleAgent(message);
    return (
      this.dispatchClipboard(message) ??
      this.dispatchBitrate(message) ??
      this.dispatchPrivacyCurtain(message) ??
      this.handle(message)
    );
  }
  /** Agent viewing sessions: Owner connections only, and the service checks Owner authority again. */
  private async handleAgent(
    message: Extract<SessionInboundMessage, { type: "stream.desktop.agent.request" }>,
  ): Promise<void> {
    const { service, allowed, kind, canConfigure, reply, deviceId } = this.dependencies;
    const agentDesktop = service?.agentDesktop;
    if (!agentDesktop) throw new Error("STREAM_UNAVAILABLE");
    if (!allowed() || kind !== "owner" || !canConfigure()) throw new Error("STREAM_ACCESS_DENIED");
    const source = this.dependencies.delivery.currentSource;
    const remote = source ? this.dependencies.isRemote?.(source) === true : false;
    const requestSignal = this.dependencies.delivery.requestSignal;
    const response = await handleAgentDesktopRequest(
      agentDesktop,
      { ownerLevel: true, deviceId: deviceId ?? "owner", remote },
      message,
    );
    // A snapshot can finish after this connection or request went away; the image is then not delivered.
    if (requestSignal.aborted || this.dependencies.delivery.currentSource !== source || !allowed())
      return;
    reply(response);
  }
  private dispatchBitrate(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "stream.desktop.bitrate.request") return;
    return this.handleBitrate(message);
  }
  private async handleBitrate(
    message: Extract<SessionInboundMessage, { type: "stream.desktop.bitrate.request" }>,
  ): Promise<void> {
    const { service, delivery, reply, allowed } = this.dependencies;
    const source = delivery.currentSource;
    if (!service || !source) throw new Error("STREAM_UNAVAILABLE");
    if (!allowed() || this.dependencies.kind === "viewer") throw new Error("STREAM_ACCESS_DENIED");
    const requestSignal = delivery.requestSignal;
    const result = await service.updateBitrate(source, message.sessionId, message.maxBitrateKbps);
    if (
      requestSignal.aborted ||
      delivery.currentSource !== source ||
      !allowed() ||
      this.dependencies.nativeAllowed?.() === false
    )
      return;
    reply({
      type: "stream.desktop.bitrate.response",
      payload: { requestId: message.requestId, result },
    });
  }
  /** Person-only: this is the sole path to the cover, and it never accepts an agent request. */
  private dispatchPrivacyCurtain(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "stream.desktop.privacy-curtain.request") return;
    return this.handlePrivacyCurtain(message);
  }
  private async handlePrivacyCurtain(
    message: Extract<SessionInboundMessage, { type: "stream.desktop.privacy-curtain.request" }>,
  ): Promise<void> {
    const { service, delivery, reply, allowed } = this.dependencies;
    const source = delivery.currentSource;
    if (!service || !source) throw new Error("STREAM_UNAVAILABLE");
    if (!allowed() || this.dependencies.kind !== "owner") throw new Error("STREAM_ACCESS_DENIED");
    const requestSignal = delivery.requestSignal;
    const result = await service.privacyCurtain(source, message.sessionId, message.action);
    if (
      requestSignal.aborted ||
      delivery.currentSource !== source ||
      !allowed() ||
      this.dependencies.nativeAllowed?.() === false
    )
      return;
    reply({
      type: "stream.desktop.privacy-curtain.response",
      payload: { requestId: message.requestId, result },
    });
  }
  private dispatchClipboard(message: SessionInboundMessage): Promise<void> | undefined {
    if (
      message.type !== "stream.desktop.clipboard.read.request" &&
      message.type !== "stream.desktop.clipboard.write.request"
    )
      return;
    return this.handleClipboard(message);
  }
  private async handleClipboard(
    message: Extract<
      SessionInboundMessage,
      { type: "stream.desktop.clipboard.read.request" | "stream.desktop.clipboard.write.request" }
    >,
  ): Promise<void> {
    const { service, delivery, reply, allowed } = this.dependencies;
    const source = delivery.currentSource;
    if (!service || !source) throw new Error("STREAM_UNAVAILABLE");
    if (!allowed()) throw new Error("STREAM_ACCESS_DENIED");
    if (this.dependencies.kind !== "owner" || !this.dependencies.canConfigure())
      throw new Error("STREAM_ACCESS_DENIED");
    const writing = message.type === "stream.desktop.clipboard.write.request";
    const requestSignal = delivery.requestSignal;
    const result = await service.nativeClipboard(
      source,
      message.sessionId,
      writing ? "write" : "read",
      message.authorized,
      writing ? message.text : undefined,
      writing
        ? {
            ...(message.png !== undefined ? { png: message.png } : {}),
            ...(message.auto === true ? { auto: true } : {}),
          }
        : {
            ...(message.sync === true ? { sync: true } : {}),
            ...(message.images === true ? { images: true } : {}),
          },
    );
    if (
      requestSignal.aborted ||
      delivery.currentSource !== source ||
      !allowed() ||
      !this.dependencies.canConfigure()
    )
      return;
    reply({
      type: writing
        ? "stream.desktop.clipboard.write.response"
        : "stream.desktop.clipboard.read.response",
      payload: { requestId: message.requestId, result },
    });
  }

  private async handle(message: SessionInboundMessage) {
    const { service, delivery, reply, allowed } = this.dependencies;
    const source = delivery.currentSource;
    if (!service || !source) throw new Error("STREAM_UNAVAILABLE");
    if (!allowed()) throw new Error("STREAM_ACCESS_DENIED");
    if (
      message.type === "stream.desktop.config.request" ||
      message.type === "stream.desktop.configure.request"
    ) {
      if (!this.dependencies.canConfigure()) throw new Error("STREAM_ACCESS_DENIED");
      if (message.type === "stream.desktop.config.request")
        reply({
          type: "stream.desktop.config.response",
          payload: { requestId: message.requestId, ...service.configuration() },
        });
      else {
        try {
          service.configure(message.config, message.password);
        } catch {
          throw new Error("STREAM_UNAVAILABLE");
        }
        reply({
          type: "stream.desktop.configure.response",
          payload: { requestId: message.requestId, saved: true },
        });
      }
    } else if (message.type === "stream.desktop.status.request") {
      await this.handleStatus(message, source, service);
    } else if (
      message.type === "stream.desktop.virtual.create.request" ||
      message.type === "stream.desktop.virtual.remove.request"
    ) {
      await this.handleVirtualDisplay(message, source, service);
    } else if (message.type === "stream.desktop.open.request") {
      await this.handleOpen(message, source, service);
    } else if (message.type === "stream.desktop.connect.request") {
      service.attach(source, message.sessionId, message.transport);
    } else if (message.type === "stream.desktop.input.request") {
      service.input(source, message.sessionId, message.instructions);
    } else if (message.type === "stream.desktop.native-input.request") {
      service.nativeInput(source, message.sessionId, message.event);
    } else if (message.type === "stream.desktop.signal.request") {
      service.nativeSignal(source, message.sessionId, message.signal);
    } else if (message.type === "stream.desktop.stop.request") {
      const stopped = service.stop(source, message.sessionId);
      reply({
        type: "stream.desktop.stop.response",
        payload: {
          requestId: message.requestId,
          result: stopped ? { status: "stopped" } : { status: "denied", code: "STREAM_REVOKED" },
        },
      });
    }
  }
  private async handleStatus(
    message: Extract<SessionInboundMessage, { type: "stream.desktop.status.request" }>,
    source: object,
    service: WholeDesktopService,
  ): Promise<void> {
    const availability = await service.status(
      this.dependencies.kind,
      this.dependencies.allowed,
      this.dependencies.canConfigure(),
      source,
      this.dependencies.nativeAllowed,
    );
    if (availability.available && this.dependencies.controlAllowed?.() === false)
      availability.grant = "desktop-view";
    this.dependencies.reply({
      type: "stream.desktop.status.response",
      payload: {
        requestId: message.requestId,
        availability,
        activeSessions: service.activeSessions,
      },
    });
  }
  private async handleVirtualDisplay(
    message: Extract<
      SessionInboundMessage,
      { type: "stream.desktop.virtual.create.request" | "stream.desktop.virtual.remove.request" }
    >,
    source: object,
    service: WholeDesktopService,
  ): Promise<void> {
    const { delivery, reply, allowed, kind } = this.dependencies;
    if (message.type === "stream.desktop.virtual.create.request") {
      if (!this.dependencies.canConfigure() || kind !== "owner")
        throw new Error("STREAM_ACCESS_DENIED");
      const operation = delivery.operation(
        () => false,
        () => undefined,
      );
      const result = await service.createVirtualDisplay(
        {
          source,
          kind,
          allowed,
          signal: operation.signal,
          onLeaseEnd: () => {
            if (this.virtualLeaseOperation === operation) this.virtualLeaseOperation = null;
            void operation.release();
          },
        },
        message.mode,
      );
      if (result.status === "created" && !operation.signal.aborted) {
        this.virtualLeaseOperation = operation;
      } else {
        await operation.release();
      }
      reply({
        type: "stream.desktop.virtual.create.response",
        payload: { requestId: message.requestId, result },
      });
    } else if (message.type === "stream.desktop.virtual.remove.request") {
      if (!this.dependencies.canConfigure() || kind !== "owner")
        throw new Error("STREAM_ACCESS_DENIED");
      const operation = delivery.operation(
        () => false,
        () => undefined,
      );
      const result = await service.removeVirtualDisplay(
        { source, kind, allowed, signal: operation.signal },
        message.screenId,
      );
      await operation.release();
      reply({
        type: "stream.desktop.virtual.remove.response",
        payload: { requestId: message.requestId, result },
      });
    }
  }

  private async handleOpen(
    message: Extract<SessionInboundMessage, { type: "stream.desktop.open.request" }>,
    source: object,
    service: WholeDesktopService,
  ): Promise<void> {
    const { delivery, reply, allowed, kind } = this.dependencies;
    if (this.dependencies.relayAllowed?.(source) === false) {
      reply({
        type: "stream.desktop.open.response",
        payload: {
          requestId: message.requestId,
          result: { status: "denied", code: "STREAM_ACCESS_DENIED" },
        },
      });
      return;
    }
    let id: string | undefined;
    const operation = delivery.operation(
      (event) =>
        event.type === "stream.desktop.data" ||
        event.type === "stream.desktop.ended" ||
        event.type === "stream.desktop.signal",
      () => {
        if (id) {
          service.stop(source, id);
          this.sessions.delete(id);
        }
      },
    );
    const result = await service.open(
      {
        source,
        kind,
        remote: this.dependencies.isRemote?.(source) ?? true,
        allowed: () => allowed() && this.dependencies.relayAllowed?.(source) !== false,
        controlAllowed: this.dependencies.controlAllowed,
        controlPermitted: this.dependencies.controlPermitted,
        nativeAllowed: this.dependencies.nativeAllowed,
        nativeInputAllowed: this.dependencies.nativeInputAllowed,
        inputPermitted: this.dependencies.inputPermitted,
        nativeClipboardAllowed: this.dependencies.canConfigure,
        signal: operation.signal,
        data: (sessionId, instructions) =>
          operation.emit({ type: "stream.desktop.data", payload: { sessionId, instructions } }),
        signalNative: (sessionId, signal) =>
          operation.emit({ type: "stream.desktop.signal", payload: { sessionId, signal } }),
        ended: (sessionId, code) => {
          operation.emit({ type: "stream.desktop.ended", payload: { sessionId, code } });
          this.sessions.delete(sessionId);
          // Let source authorization deliver the final event before retiring its proof.
          setTimeout(() => {
            void operation.release();
          }, 0).unref();
        },
      },
      message,
    );
    if (result.status === "opened") {
      id = result.session.sessionId;
      if (operation.signal.aborted) {
        service.stop(source, id);
        return;
      }
      this.sessions.set(id, { source, operation });
    } else await operation.release();
    reply({
      type: "stream.desktop.open.response",
      payload: { requestId: message.requestId, result },
    });
  }

  revoke() {
    for (const session of this.sessions.values()) void session.operation.release();
    void this.virtualLeaseOperation?.release();
    this.virtualLeaseOperation = null;
  }
  engineLost(): void {
    this.dependencies.service?.engineLost();
    void this.virtualLeaseOperation?.release();
    this.virtualLeaseOperation = null;
  }
  hostLockChanged(): void {
    this.dependencies.service?.reconcileNativeAccess();
  }
  policyChanged(): void {
    this.dependencies.service?.reconcileAccess();
  }
}
