import type {
  ChannelAgentConnectionConfig,
  ChannelAgentConnectionStatus,
  ChannelAgentPlatform,
} from "@getpaseo/protocol/channel-agent";

import type {
  ApprovalPromptStatus,
  ApprovalScope,
  ChannelPromptInbox,
  ChannelPromptSurface,
} from "../channel-prompts/index.js";

/**
 * A picture the sender attached (ADR-0241). Only PNG and JPEG, at most 4 MiB each and three per
 * message, base64. The adapter fetched it from the platform's own authenticated API; the host
 * validates it again before any provider sees it. Never stored: a restart drops it.
 */
export interface ChannelInboundImage {
  mimeType: "image/png" | "image/jpeg";
  data: string;
}
/** A document the sender attached, base64. Telegram only; never stored by the chat service. */
export interface ChannelInboundFile {
  name: string;
  mimeType: string;
  data: string;
}
export interface ChannelInboundMessage {
  eventId: string;
  platform: ChannelAgentPlatform;
  workspaceId: string;
  channelId: string;
  threadId: string;
  userId: string;
  text: string;
  occurredAt: string;
  /** From transport metadata only (never message text); absent when the adapter cannot tell. */
  chatKind?: "dm" | "group" | "unknown";
  /** Pictures sent with the message; `text` is then the caption, or a short placeholder. */
  images?: ChannelInboundImage[];
  files?: ChannelInboundFile[];
  /** Set by the host, never by a transport: this message joins the thread's group conversation. */
  sharedRoom?: boolean;
}
export interface ChannelDelivery {
  message: ChannelInboundMessage;
  /** Captured by the authenticated adapter; no caller-selected destination. */
  reply(text: string, signal: AbortSignal): Promise<void>;
  /**
   * What this authenticated adapter can show the sender privately (one-time-code prompt,
   * approval card). Present only on a chat message from an allowlisted author; absent means
   * the host must not offer in-chat prompts.
   */
  prompts?: ChannelPromptSurface;
  /**
   * Shows the sender that this turn is running (typing, one message edited in place, Stop).
   * `stop` ends exactly this turn. The next `reply` replaces the message. Absent where the platform
   * cannot do it.
   */
  progress?(stop: () => Promise<void>): ChannelProgress;
}
export interface ChannelProgress {
  /** The partial answer, already redacted; called only when the message is about to be edited. */
  update(render: () => string): void;
  /** The turn is over. A message `reply` did not replace gets the note and loses its button. */
  end(note?: string): Promise<void>;
}
/** Where a message the host starts (not an answer to a live delivery) goes. */
export interface ChannelNotifyTarget {
  channelId: string;
  threadId?: string;
  /** WhatsApp Cloud addresses the person; every other platform addresses the chat. */
  userId?: string;
}
export interface ChannelTransport {
  /** Telegram only: forum topics the bot created, kept per chat (ADR-0205). */
  topics?: {
    list(): { chatId: string; name: string; threadId: number }[];
    ensure(
      chatId: string,
      name: string,
    ): Promise<{ ok: true; threadId: number; created: boolean } | { ok: false; code: string }>;
    rename(
      chatId: string,
      threadId: number,
      name: string,
    ): Promise<{ ok: true; threadId: number; created: boolean } | { ok: false; code: string }>;
  };
  /**
   * Send text to an approved chat without a live delivery: the restart "back online" notice and
   * the replay of messages held across a restart. Absent or throwing means the platform cannot
   * do it from here and the host falls back to its older behavior.
   */
  notify?(target: ChannelNotifyTarget, text: string, signal: AbortSignal): Promise<void>;
  /**
   * Host drain: stop fetching new updates while replies and notices keep
   * working, so an update nobody will admit stays on the platform for the next start. Only
   * transports that fetch (long-poll) implement it.
   */
  stopInbound?(): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  status(): Pick<ChannelAgentConnectionStatus, "state" | "diagnosticCode">;
  handleWebhook?(request: Request): Promise<Response>;
}
export type ChannelTransportFactory = (options: {
  connection: ChannelAgentConnectionConfig;
  directory: string;
  signal: AbortSignal;
  onMessage(delivery: ChannelDelivery): Promise<void>;
  /** Answers to in-chat prompts. Adapters authorize the sender before calling it. */
  prompts?: ChannelPromptInbox;
  /** Fixed diagnostic codes only; never message text. */
  onDiagnostic?: (code: string) => void;
  /**
   * Direct-message pairing (ADR-0202). Present on every transport; the host decides whether the
   * connection's `dmPolicy` offers codes. Adapters call it with metadata only, never message text,
   * and send back the returned text (if any) to the sender's own direct message.
   */
  pairing?: ChannelPairingInbox;
}) => ChannelTransport;
export interface ChannelPairingInbox {
  request(sender: { userId: string; channelId: string }): Promise<string | undefined>;
  /**
   * A direct message the access policy refused, from metadata only (the text was never read). The
   * host decides whether the owner hears about it; the sender never gets an answer.
   */
  ignored?(sender: { userId: string; channelId: string }): void;
}
/** Lets a running turn ask its author for approval in the same chat. */
export interface ChannelRunInteraction {
  requestApproval(input: {
    title: string;
    detail: string;
    /** The detail leaves something out, so this request can only be denied from chat. */
    denyOnly?: boolean;
    scopes?: readonly ApprovalScope[];
    stillPending?: () => boolean;
  }): Promise<ApprovalPromptStatus>;
}
export interface ChannelConversation {
  agentId: string;
  workspaceId: string;
}
/** Host-captured configuring principal and physical request-source lifetime. */
export interface ChannelManagementAdmission {
  assertCurrent(): void;
}
/**
 * The fields host execution needs from a connection. `channel-agent` supplies its published
 * configuration; the A2A feature supplies its own peer-bound connection.
 */
export interface ChannelConnection {
  connectionId: string;
  platform: string;
  enabled: boolean;
  mode: "chat" | "project";
  projectId: string | null;
  provider: string;
  allowedUserIds: string[];
  allowedChannelIds: string[];
  dmPolicy?: "allowlist" | "pairing" | "disabled";
  groupPolicy?: "allowlist" | "disabled";
  senderRules?: { channelId: string; topicId?: string; userIds: string[] }[];
  /** ADR-0350: direct messages go to this Bot conversation. Such a turn never prompts in chat. */
  bot?: { agentId: string; dotId: string; ownSendersOnly?: boolean };
}
export interface ChannelExecution {
  authorize(
    connection: ChannelConnection,
    message?: ChannelInboundMessage,
    conversation?: ChannelConversation,
  ): Promise<boolean>;
  create(
    connection: ChannelConnection,
    message: ChannelInboundMessage,
    key: string,
    signal: AbortSignal,
  ): Promise<ChannelConversation>;
  run(
    connection: ChannelConnection,
    message: ChannelInboundMessage,
    conversation: ChannelConversation,
    signal: AbortSignal,
    assertLive: () => void,
    interaction?: ChannelRunInteraction,
    /** The answer so far, unredacted. Only General chat reports it. */
    onText?: (text: string) => void,
  ): Promise<{ status: "completed" | "needs_input" | "canceled"; text: string }>;
  cancel(conversation: ChannelConversation, expectedEventId?: string): Promise<void>;
}
