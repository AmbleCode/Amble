import type pino from "pino";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import {
  createAiGatewayFetchEnvironment,
  probeAiGateway,
  type AiGatewayEnvironment,
} from "../../features/routing/ai-gateway/index.js";

export interface AiGatewaySessionHost {
  emit(msg: SessionOutboundMessage): void;
}

export interface AiGatewaySessionOptions {
  host: AiGatewaySessionHost;
  logger: pino.Logger;
  environment?: AiGatewayEnvironment;
}

export class AiGatewaySession {
  private readonly host: AiGatewaySessionHost;
  private readonly logger: pino.Logger;
  private readonly environment: AiGatewayEnvironment;

  constructor(options: AiGatewaySessionOptions) {
    this.host = options.host;
    this.logger = options.logger;
    this.environment = options.environment ?? createAiGatewayFetchEnvironment();
  }

  private emitError(request: { type: string; requestId: string }, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error({ err: error, requestType: request.type }, "AI gateway probe failed");
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        error: message,
        code: "ai_gateway_failed",
      },
    });
  }

  async handleProbeRequest(
    msg: Extract<SessionInboundMessage, { type: "aigateway.probe.request" }>,
  ): Promise<void> {
    try {
      const result = await probeAiGateway(this.environment, {
        baseUrl: msg.baseUrl,
        apiKey: msg.apiKey,
      });
      this.host.emit({
        type: "aigateway.probe.response",
        payload: {
          ...result,
          // The wire contract carries identity only; gateway metadata is provider-internal.
          models: result.models.map((model) => ({
            id: model.id,
            ...(model.ownedBy ? { ownedBy: model.ownedBy } : {}),
          })),
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error);
    }
  }
}
