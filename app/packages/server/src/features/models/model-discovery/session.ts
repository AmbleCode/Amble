import type pino from "pino";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { ModelServerDiscoveryEnvironment } from "../../../integrations/model-server-discovery/index.js";
import { ModelServerDiscovery } from "./discovery.js";

export interface ModelDiscoverySessionHost {
  emit(msg: SessionOutboundMessage): void;
}

export interface ModelDiscoverySessionOptions {
  host: ModelDiscoverySessionHost;
  logger: pino.Logger;
  environment?: ModelServerDiscoveryEnvironment;
  discovery?: Pick<ModelServerDiscovery, "discover">;
}

const FAILED_DIAGNOSTIC = {
  code: "MODEL_DISCOVERY_FAILED",
  message: "We couldn't search for model servers. Try again.",
};

/**
 * Authorized discovery session. It emits candidates for the client to display and hands
 * nothing to the config store; a chosen candidate still goes through the existing
 * local-models connect/add path.
 */
export class ModelDiscoverySession {
  private readonly host: ModelDiscoverySessionHost;
  private readonly logger: pino.Logger;
  private readonly discovery: Pick<ModelServerDiscovery, "discover">;

  constructor(options: ModelDiscoverySessionOptions) {
    this.host = options.host;
    this.logger = options.logger;
    this.discovery =
      options.discovery ??
      new ModelServerDiscovery({ environment: options.environment });
  }

  async handleRequest(
    msg: Extract<SessionInboundMessage, { type: "modelserver.discovery.request" }>,
  ): Promise<void> {
    try {
      const result = await this.discovery.discover(msg.options);
      this.logger.info(
        {
          candidates: result.candidates.length,
          sources: [...new Set(result.candidates.map((candidate) => candidate.source))],
          scannedHosts: result.scannedHosts,
          truncated: result.truncated,
        },
        "Model server discovery completed",
      );
      this.host.emit({
        type: "modelserver.discovery.response",
        payload: { ...result, requestId: msg.requestId },
      });
    } catch {
      // No address, credential or raw exception is logged or sent.
      this.logger.warn({}, "Model server discovery failed");
      this.host.emit({
        type: "modelserver.discovery.response",
        payload: {
          requestId: msg.requestId,
          candidates: [],
          diagnostics: [FAILED_DIAGNOSTIC],
          truncated: false,
          deadlineReached: false,
          scannedHosts: 0,
        },
      });
    }
  }
}
