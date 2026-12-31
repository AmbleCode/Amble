import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type { ChannelManagementAdmission } from "../../../features/chat-agents/channel-agent/index.js";
import {
  ChannelAgentConnectionStatusSchema,
  type ChannelAgentConnectionConfig,
  type ChannelAgentConnectionStatus,
} from "@getpaseo/protocol/channel-agent";
import type { ChannelRoom, ChannelRoomSurface } from "@getpaseo/protocol/channel-rooms";

export interface ChannelAgentSessionService {
  room?(
    surface: ChannelRoomSurface,
    connectionId: string,
    channelId: string,
    value: ChannelRoom | null | undefined,
  ): Promise<ChannelRoom | null>;
  list(): Promise<ChannelAgentConnectionStatus[]>;
  configure(
    connection: ChannelAgentConnectionConfig,
    admission: ChannelManagementAdmission,
  ): Promise<ChannelAgentConnectionStatus>;
  remove(connectionId: string, admission: ChannelManagementAdmission): Promise<unknown>;
  pairingList(
    connectionId: string,
    admission: ChannelManagementAdmission,
  ): {
    pending: { userId: string; requestedAt: number; expiresAt: number }[];
    lockedUntil?: number;
  };
  pairingApprove(
    connectionId: string,
    code: string,
    admission: ChannelManagementAdmission,
  ): Promise<
    | { outcome: "approved"; userId: string }
    | { outcome: "invalid" | "expired" | "full" }
    | { outcome: "locked"; lockedUntil: number }
  >;
  pairingClear(connectionId: string, admission: ChannelManagementAdmission): number;
  topicsList(
    connectionId: string,
    admission: ChannelManagementAdmission,
  ): { chatId: string; name: string; threadId: number }[];
  topicsChange(
    connectionId: string,
    change: { chatId: string; name: string; threadId?: number },
    admission: ChannelManagementAdmission,
  ): Promise<
    | { outcome: "created" | "existing" | "renamed"; threadId: number }
    | { outcome: "failed"; code: string }
  >;
}
const iso = (ms: number) => new Date(ms).toISOString();
/** Platforms an older client's strict enum cannot parse; hidden unless it advertises the capability. */
const WEBHOOK_CHANNEL_PLATFORMS = new Set(["nextcloud-talk", "synology-chat"]);
// COMPAT(channelAgentImessage): added in 0.2.10 with WeCom and QQ. An older client cannot parse
// these platform names; retain through 2027-12-30.
const PLATFORMS_ADDED_IN_0210 = new Set(["imessage", "wecom", "qq"]);

/** Existing SessionAuthorization admits management before this dispatcher. */
export function createChannelAgentSessionHandler(options: {
  service?: ChannelAgentSessionService;
  emit(message: SessionOutboundMessage): void;
  active(): boolean;
  captureManagement(): ChannelManagementAdmission;
  /** True when this client parses the Nextcloud Talk and Synology Chat platform values. */
  supportsWebhookChannels?(): boolean;
  /** True when this client parses the iMessage platform value. */
  supportsImessage?(): boolean;
  /** True when this client parses a connection that names a Bot (ADR-0350). */
  supportsBotTarget?(): boolean;
}) {
  const current = () => {
    if (!options.service) throw new Error("CHANNEL_AGENT_UNAVAILABLE");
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
      case "channel.agent.connections.list.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const connections = (await current().list())
            .filter(
              (value) =>
                options.supportsWebhookChannels?.() !== false ||
                !WEBHOOK_CHANNEL_PLATFORMS.has(value.platform),
            )
            .filter(
              (value) =>
                options.supportsImessage?.() !== false ||
                !PLATFORMS_ADDED_IN_0210.has(value.platform),
            )
            // COMPAT(chatBotTarget): an older client cannot parse the field; it keeps working.
            .filter((value) => options.supportsBotTarget?.() === true || !value.bot)
            .map((value) => ChannelAgentConnectionStatusSchema.parse(value));
          emit(
            {
              type: "channel.agent.connections.list.response",
              payload: { requestId: message.requestId, connections },
            },
            admission,
          );
        })();
      case "channel.agent.connections.configure.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const connection = ChannelAgentConnectionStatusSchema.parse(
            await current().configure(message.connection, admission),
          );
          emit(
            {
              type: "channel.agent.connections.configure.response",
              payload: { requestId: message.requestId, connection },
            },
            admission,
          );
        })();
      case "channel.agent.connections.remove.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          await current().remove(message.connectionId, admission);
          emit(
            {
              type: "channel.agent.connections.remove.response",
              payload: { requestId: message.requestId, connectionId: message.connectionId },
            },
            admission,
          );
        })();
      case "channel.agent.rooms.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const service = current();
          if (!service.room) throw new Error("CHANNEL_AGENT_UNAVAILABLE");
          const room = await service.room(
            message.surface,
            message.connectionId,
            message.channelId,
            message.room,
          );
          emit(
            {
              type: "channel.agent.rooms.response",
              payload: { requestId: message.requestId, room },
            },
            admission,
          );
        })();
      case "channel.agent.pairing.list.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const listed = current().pairingList(message.connectionId, admission);
          emit(
            {
              type: "channel.agent.pairing.list.response",
              payload: {
                requestId: message.requestId,
                connectionId: message.connectionId,
                pending: listed.pending.map((item) => ({
                  userId: item.userId,
                  requestedAt: iso(item.requestedAt),
                  expiresAt: iso(item.expiresAt),
                })),
                ...(listed.lockedUntil ? { lockedUntil: iso(listed.lockedUntil) } : {}),
              },
            },
            admission,
          );
        })();
      case "channel.agent.pairing.approve.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const result = await current().pairingApprove(
            message.connectionId,
            message.code,
            admission,
          );
          emit(
            {
              type: "channel.agent.pairing.approve.response",
              payload: {
                requestId: message.requestId,
                connectionId: message.connectionId,
                outcome: result.outcome,
                ...(result.outcome === "approved" ? { userId: result.userId } : {}),
                ...(result.outcome === "locked" ? { lockedUntil: iso(result.lockedUntil) } : {}),
              },
            },
            admission,
          );
        })();
      case "channel.agent.pairing.clear.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const cleared = current().pairingClear(message.connectionId, admission);
          emit(
            {
              type: "channel.agent.pairing.clear.response",
              payload: {
                requestId: message.requestId,
                connectionId: message.connectionId,
                cleared,
              },
            },
            admission,
          );
        })();
      case "channel.agent.topics.list.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const topics = current().topicsList(message.connectionId, admission);
          emit(
            {
              type: "channel.agent.topics.list.response",
              payload: { requestId: message.requestId, connectionId: message.connectionId, topics },
            },
            admission,
          );
        })();
      case "channel.agent.topics.ensure.request":
      case "channel.agent.topics.rename.request":
        return (async () => {
          const admission = options.captureManagement();
          admission.assertCurrent();
          const rename = message.type === "channel.agent.topics.rename.request";
          const result = await current().topicsChange(
            message.connectionId,
            {
              chatId: message.chatId,
              name: message.name,
              ...(rename ? { threadId: message.threadId } : {}),
            },
            admission,
          );
          const payload = {
            requestId: message.requestId,
            connectionId: message.connectionId,
            ...result,
          };
          emit(
            rename
              ? { type: "channel.agent.topics.rename.response", payload }
              : { type: "channel.agent.topics.ensure.response", payload },
            admission,
          );
        })();
      default:
        return undefined;
    }
  };
}
