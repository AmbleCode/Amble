import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { listServiceConnectionAgentTools } from "./agent-tool-list.js";
import type { ServiceConnectionsService } from "./service.js";

function listPayload(service: ServiceConnectionsService, requestId: string) {
  const connections = service.list();
  const providerIds = connections.map((connection) => connection.providerId);
  return { requestId, connections, agentTools: listServiceConnectionAgentTools(providerIds) };
}

export function dispatchServiceConnectionMessage(
  service: ServiceConnectionsService,
  message: SessionInboundMessage,
  emit: (message: SessionOutboundMessage) => void,
): Promise<void> | undefined {
  switch (message.type) {
    case "connections.list.request":
      return Promise.resolve().then(() =>
        emit({
          type: "connections.list.response",
          payload: listPayload(service, message.requestId),
        }),
      );
    case "connections.oauth.start.request":
      return service.start(message.providerId).then((result) =>
        emit({
          type: "connections.oauth.start.response",
          payload: { requestId: message.requestId, result },
        }),
      );
    case "connections.oauth.status.request":
      return Promise.resolve().then(() =>
        emit({
          type: "connections.oauth.status.response",
          payload: { requestId: message.requestId, ...service.status(message.attemptId) },
        }),
      );
    case "connections.oauth.disconnect.request":
      return Promise.resolve().then(() =>
        emit({
          type: "connections.oauth.disconnect.response",
          payload: {
            requestId: message.requestId,
            connection: service.disconnect(message.providerId),
          },
        }),
      );
    case "connections.oauth.token.save.request":
      return Promise.resolve().then(() =>
        emit({
          type: "connections.oauth.token.save.response",
          payload: {
            requestId: message.requestId,
            result: service.saveAccessToken({
              providerId: message.providerId,
              accessToken: message.accessToken,
            }),
          },
        }),
      );
    case "connections.oauth.client.save.request":
      return Promise.resolve().then(() =>
        emit({
          type: "connections.oauth.client.save.response",
          payload: {
            requestId: message.requestId,
            result: service.saveClient({
              providerId: message.providerId,
              clientId: message.clientId,
              ...(message.clientSecret !== undefined ? { clientSecret: message.clientSecret } : {}),
            }),
          },
        }),
      );
    default:
      return undefined;
  }
}
