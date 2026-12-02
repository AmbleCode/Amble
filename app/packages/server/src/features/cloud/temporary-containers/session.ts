import type pino from "pino";
import {
  ContainerActionResponseSchema,
  ContainerToolResponseSchema,
  TemporaryContainerCreateResponseSchema,
  TemporaryContainerListResponseSchema,
  TemporaryContainerRemoveResponseSchema,
} from "@getpaseo/protocol/temporary-containers";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { TemporaryContainersService } from "./service.js";

export interface TemporaryContainersSessionHost {
  emit(msg: SessionOutboundMessage): void;
}

export interface TemporaryContainersSessionOptions {
  readonly host: TemporaryContainersSessionHost;
  readonly logger: pino.Logger;
  /** Re-checked at the feature boundary; creating containers runs host-level commands. */
  readonly authorized: () => boolean;
  readonly service: TemporaryContainersService;
}

/**
 * Session boundary for temporary containers. The router already enforces
 * `daemon.manage`; this handler re-checks it so an app-only viewer or a narrower
 * grant can never reach the container runtime, and it strips unexpected fields
 * before a response leaves the host.
 */
export class TemporaryContainersSession {
  private readonly host: TemporaryContainersSessionHost;
  private readonly logger: pino.Logger;
  private readonly authorized: () => boolean;
  private readonly service: TemporaryContainersService;

  constructor(options: TemporaryContainersSessionOptions) {
    this.host = options.host;
    this.logger = options.logger;
    this.authorized = options.authorized;
    this.service = options.service;
  }

  private deny(request: { type: string; requestId: string }): void {
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: "TEMPORARY_CONTAINERS_DENIED",
        error: "Managing temporary containers requires host management access on this host.",
      },
    });
  }

  async handleListRequest(
    msg: Extract<SessionInboundMessage, { type: "sandbox.container.list.request" }>,
  ): Promise<void> {
    if (!this.authorized()) {
      this.deny(msg);
      return;
    }
    try {
      const result = await this.service.list(msg.scope);
      const payload = TemporaryContainerListResponseSchema.parse({
        type: "sandbox.container.list.response",
        payload: { ...result, requestId: msg.requestId },
      }).payload;
      this.host.emit({ type: "sandbox.container.list.response", payload });
    } catch (error) {
      this.fail(msg, error);
    }
  }

  async handleCreateRequest(
    msg: Extract<SessionInboundMessage, { type: "sandbox.container.create.request" }>,
  ): Promise<void> {
    if (!this.authorized()) {
      this.deny(msg);
      return;
    }
    try {
      const result = await this.service.create({
        image: msg.image,
        ...(msg.name ? { name: msg.name } : {}),
        ttlMinutes: msg.ttlMinutes,
      });
      const payload = TemporaryContainerCreateResponseSchema.parse({
        type: "sandbox.container.create.response",
        payload: { ...result, requestId: msg.requestId },
      }).payload;
      this.host.emit({ type: "sandbox.container.create.response", payload });
    } catch (error) {
      this.fail(msg, error);
    }
  }

  async handleRemoveRequest(
    msg: Extract<SessionInboundMessage, { type: "sandbox.container.remove.request" }>,
  ): Promise<void> {
    if (!this.authorized()) {
      this.deny(msg);
      return;
    }
    try {
      const result = await this.service.remove({ containerId: msg.containerId });
      const payload = TemporaryContainerRemoveResponseSchema.parse({
        type: "sandbox.container.remove.response",
        payload: { ...result, requestId: msg.requestId },
      }).payload;
      this.host.emit({ type: "sandbox.container.remove.response", payload });
    } catch (error) {
      this.fail(msg, error);
    }
  }

  async handleActionRequest(
    msg: Extract<SessionInboundMessage, { type: "sandbox.container.action.request" }>,
  ): Promise<void> {
    if (!this.authorized()) {
      this.deny(msg);
      return;
    }
    try {
      const result = await this.service.action({
        containerId: msg.containerId,
        action: msg.action,
      });
      const payload = ContainerActionResponseSchema.parse({
        type: "sandbox.container.action.response",
        payload: { ...result, requestId: msg.requestId },
      }).payload;
      this.host.emit({ type: "sandbox.container.action.response", payload });
    } catch (error) {
      this.fail(msg, error);
    }
  }

  async handleToolRequest(
    msg: Extract<SessionInboundMessage, { type: "sandbox.container.tool.request" }>,
  ): Promise<void> {
    if (!this.authorized()) {
      this.deny(msg);
      return;
    }
    try {
      const { type: _type, requestId: _requestId, ...input } = msg;
      const result = await this.service.tool(input);
      const payload = ContainerToolResponseSchema.parse({
        type: "sandbox.container.tool.response",
        payload: { ...result, requestId: msg.requestId },
      }).payload;
      this.host.emit({ type: "sandbox.container.tool.response", payload });
    } catch (error) {
      this.fail(msg, error);
    }
  }

  private fail(msg: { type: string; requestId: string }, error: unknown): void {
    // Only a fixed message leaves the host; command output and paths do not.
    this.logger.error(
      { err: error instanceof Error ? error.name : "unknown", requestType: msg.type },
      "Temporary container request failed",
    );
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: msg.requestId,
        requestType: msg.type,
        code: "TEMPORARY_CONTAINERS_FAILED",
        error: "The temporary container request failed. Check the host container runtime.",
      },
    });
  }
}
