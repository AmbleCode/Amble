import type pino from "pino";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import {
  ConnectedCliAgentError,
  type ConnectedCliAgentService,
} from "../../features/providers/connected-cli-agents/index.js";

type ConnectedCliMessage = Extract<SessionInboundMessage, { type: `cli-agents.${string}` }>;

export interface ConnectedCliSessionOptions {
  service?: ConnectedCliAgentService;
  logger: pino.Logger;
  emit(message: SessionOutboundMessage): void;
}

/** Explicit work-context links for CLI agents the owner already runs; no transcripts are read. */
export class ConnectedCliSession {
  constructor(private readonly options: ConnectedCliSessionOptions) {}

  dispatch(msg: SessionInboundMessage): Promise<void> | undefined {
    const { service } = this.options;
    if (!service || !msg.type.startsWith("cli-agents.")) return undefined;
    return this.run(msg as ConnectedCliMessage, service);
  }

  private async run(msg: ConnectedCliMessage, service: ConnectedCliAgentService): Promise<void> {
    const { emit } = this.options;
    try {
      switch (msg.type) {
        case "cli-agents.find-tools.request":
          emit({
            type: "cli-agents.find-tools.response",
            payload: { requestId: msg.requestId, tools: await service.findTools(msg.command) },
          });
          return;
        case "cli-agents.discover.request":
          emit({
            type: "cli-agents.discover.response",
            payload: { requestId: msg.requestId, ...(await service.discover(msg.workspaceId)) },
          });
          return;
        case "cli-agents.list.request":
          emit({
            type: "cli-agents.list.response",
            payload: { requestId: msg.requestId, entries: await service.list() },
          });
          return;
        case "cli-agents.connect.request":
          emit({
            type: "cli-agents.connect.response",
            payload: { requestId: msg.requestId, entries: await service.connect(msg) },
          });
          return;
        case "cli-agents.start.request":
          emit({
            type: "cli-agents.start.response",
            payload: { requestId: msg.requestId, entries: await service.start(msg) },
          });
          return;
        case "cli-agents.attach-terminal.request":
          emit({
            type: "cli-agents.attach-terminal.response",
            payload: { requestId: msg.requestId, entries: await service.attachTerminal(msg) },
          });
          return;
        case "cli-agents.disconnect.request":
          emit({
            type: "cli-agents.disconnect.response",
            payload: { requestId: msg.requestId, entries: await service.disconnect(msg.id) },
          });
          return;
      }
    } catch (error) {
      this.options.logger.warn(
        { err: error, operation: msg.type },
        "Connected CLI work request failed",
      );
      emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          ...(error instanceof ConnectedCliAgentError
            ? { error: error.message, code: error.code }
            : { error: "CLI work is temporarily unavailable.", code: "CLI_AGENT_REQUEST_FAILED" }),
        },
      });
    }
  }
}
