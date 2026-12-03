import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type {
  ChatShareService,
  ChatShareSummary,
} from "../../../features/conversations/chat-share/index.js";

const toWire = (share: ChatShareSummary) => ({
  id: share.id,
  createdAt: share.createdAt,
  expiresAt: share.expiresAt,
  reads: share.reads,
  maxReads: share.maxReads,
  lastReadAt: share.lastReadAt,
  ...(share.hosted ? { hosted: true } : {}),
});

/**
 * Create, list and revoke chat shares. SessionAuthorization admits `workspace.write`
 * before this dispatcher runs, and the Developer allowlist does not name these messages,
 * so only an Owner connection reaches it. Failures carry a code, never host detail.
 */
export function createChatShareSessionHandler(options: {
  service?: ChatShareService;
  emit(message: SessionOutboundMessage): void;
  active(): boolean;
  /** The connection's principal, or null for the local owner. */
  createdBy(): string | null;
}) {
  const emit = (message: SessionOutboundMessage) => {
    if (options.active()) options.emit(message);
  };
  return (message: SessionInboundMessage): Promise<void> | undefined => {
    const service = options.service;
    switch (message.type) {
      case "chat.share.create.request":
        return (async () => {
          const result = service
            ? await service.create({
                agentId: message.agentId,
                createdBy: options.createdBy(),
                ttlMinutes: message.ttlMinutes,
                hosted: message.hosted === true,
              })
            : ({ ok: false, code: "CHAT_SHARE_UNAVAILABLE" } as const);
          emit({
            type: "chat.share.create.response",
            payload: {
              requestId: message.requestId,
              agentId: message.agentId,
              code: result.ok ? result.code : null,
              share: result.ok ? toWire(result.share) : null,
              error: result.ok ? null : result.code,
            },
          });
        })();
      case "chat.share.list_shares.request":
        return (async () => {
          const shares = service ? await service.listAll(message.agentId) : [];
          emit({
            type: "chat.share.list_shares.response",
            payload: {
              requestId: message.requestId,
              agentId: message.agentId,
              shares: shares.map(toWire),
              error: service ? null : "CHAT_SHARE_UNAVAILABLE",
            },
          });
        })();
      case "chat.share.revoke.request":
        return (async () => {
          const result = service
            ? await service.revokeAny({ id: message.shareId, agentId: message.agentId })
            : { revoked: false, error: "CHAT_SHARE_UNAVAILABLE" };
          emit({
            type: "chat.share.revoke.response",
            payload: {
              requestId: message.requestId,
              agentId: message.agentId,
              revoked: result.revoked,
              error: result.error,
            },
          });
        })();
      default:
        return undefined;
    }
  };
}
