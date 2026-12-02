import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type { ChannelManagementAdmission } from "../../../features/chat-agents/channel-agent/index.js";
import type { A2AService } from "../../../features/chat-agents/a2a-channel/index.js";

/** Owner-only A2A management (ADR-0136). Existing SessionAuthorization admits before this. */
export function createA2ASessionHandler(options: {
  service?: A2AService;
  emit(message: SessionOutboundMessage): void;
  active(): boolean;
  captureManagement(): ChannelManagementAdmission;
}) {
  const current = (): A2AService => {
    if (!options.service) throw new Error("A2A_UNAVAILABLE");
    return options.service;
  };
  const emit = (message: SessionOutboundMessage, admission: ChannelManagementAdmission) => {
    if (!options.active()) return;
    try {
      admission.assertCurrent();
    } catch {
      return;
    }
    options.emit(message);
  };
  return (message: SessionInboundMessage): Promise<void> | undefined => {
    switch (message.type) {
      case "a2a.status.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const status = current().status();
          emit(
            {
              type: "a2a.status.response",
              payload: {
                requestId: message.requestId,
                enabled: status.enabled,
                ...(status.publicWebhookUrl ? { publicWebhookUrl: status.publicWebhookUrl } : {}),
                routePath: status.routePath,
                peers: status.peers,
              },
            },
            admission,
          );
        })();
      case "a2a.configure.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const result = await current().configure(
            {
              enabled: message.enabled,
              ...(message.publicWebhookUrl ? { publicWebhookUrl: message.publicWebhookUrl } : {}),
            },
            admission,
          );
          emit(
            {
              type: "a2a.configure.response",
              payload: { requestId: message.requestId, enabled: result.enabled },
            },
            admission,
          );
        })();
      case "a2a.peers.list.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          emit(
            {
              type: "a2a.peers.list.response",
              payload: { requestId: message.requestId, peers: current().status().peers },
            },
            admission,
          );
        })();
      case "a2a.peers.create.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const created = await current().createPeer(
            {
              name: message.peer.name,
              projectId: message.peer.projectId,
              perMinute: message.peer.perMinute,
              perDay: message.peer.perDay,
            },
            admission,
          );
          emit(
            {
              type: "a2a.peers.create.response",
              payload: {
                requestId: message.requestId,
                peer: created.peer,
                token: created.token,
              },
            },
            admission,
          );
        })();
      case "a2a.peers.remove.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          await current().removePeer(message.peerId, admission);
          emit(
            {
              type: "a2a.peers.remove.response",
              payload: { requestId: message.requestId, peerId: message.peerId },
            },
            admission,
          );
        })();
      default:
        return undefined;
    }
  };
}
