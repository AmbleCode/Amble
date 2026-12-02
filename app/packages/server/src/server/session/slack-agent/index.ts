import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import {
  SlackAgentConnectionStatusSchema,
  type SlackPromptAppStatus,
  type SlackAgentConnectionConfig,
  type SlackAgentConnectionStatus,
} from "@getpaseo/protocol/slack-agent";

export interface SlackAgentSessionService {
  list(): Promise<SlackAgentConnectionStatus[]>;
  configure(connection: SlackAgentConnectionConfig): Promise<SlackAgentConnectionStatus>;
  remove(connectionId: string): Promise<unknown>;
  /** Present only when the host can run in-chat prompts (ADR-0197). */
  setPromptApp?(
    connectionId: string,
    app: { botToken: string; appToken: string } | null,
  ): Promise<SlackPromptAppStatus>;
  promptAppStatus?(): Promise<SlackPromptAppStatus[]> | SlackPromptAppStatus[];
}

/** SessionAuthorization owns admission; this adapter only composes the feature. */
export function createSlackAgentSessionHandler(options: {
  service?: SlackAgentSessionService;
  emit(message: SessionOutboundMessage): void;
  active(): boolean;
}) {
  const emit = (message: SessionOutboundMessage) => {
    if (options.active()) options.emit(message);
  };
  const service = () => {
    if (!options.service) throw new Error("SLACK_AGENT_UNAVAILABLE");
    return options.service;
  };
  return (message: SessionInboundMessage): Promise<void> | undefined => {
    switch (message.type) {
      case "slack.agent.connections.list.request":
        return (async () => {
          const connections = (await service().list()).map((value) =>
            SlackAgentConnectionStatusSchema.parse(value),
          );
          emit({
            type: "slack.agent.connections.list.response",
            payload: { requestId: message.requestId, connections },
          });
        })();
      case "slack.agent.connections.configure.request":
        return (async () => {
          const connection = SlackAgentConnectionStatusSchema.parse(
            await service().configure(message.connection),
          );
          emit({
            type: "slack.agent.connections.configure.response",
            payload: { requestId: message.requestId, connection },
          });
        })();
      case "slack.agent.connections.remove.request":
        return (async () => {
          await service().remove(message.connectionId);
          emit({
            type: "slack.agent.connections.remove.response",
            payload: { requestId: message.requestId, connectionId: message.connectionId },
          });
        })();
      case "slack.agent.prompt-app.set.request":
        return (async () => {
          const set = service().setPromptApp;
          if (!set) throw new Error("SLACK_PROMPT_APP_UNAVAILABLE");
          const status = await set.call(service(), message.connectionId, message.app);
          emit({
            type: "slack.agent.prompt-app.set.response",
            payload: { requestId: message.requestId, status },
          });
        })();
      case "slack.agent.prompt-app.status.request":
        return (async () => {
          const read = service().promptAppStatus;
          if (!read) throw new Error("SLACK_PROMPT_APP_UNAVAILABLE");
          emit({
            type: "slack.agent.prompt-app.status.response",
            payload: { requestId: message.requestId, apps: await read.call(service()) },
          });
        })();
      default:
        return undefined;
    }
  };
}
