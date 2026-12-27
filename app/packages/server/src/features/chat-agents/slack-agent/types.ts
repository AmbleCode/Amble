import { z } from "zod";
import type { SlackAgentConnectionConfig } from "@getpaseo/protocol/slack-agent";
import type { ApprovalPromptStatus, ApprovalScope } from "../channel-prompts/index.js";
export type {
  SlackAgentConnectionConfig,
  SlackAgentConnectionStatus,
} from "@getpaseo/protocol/slack-agent";
const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
export const SlackInboundJobSchema = z
  .object({
    id: Id,
    installationId: Id,
    teamId: Id,
    userId: Id,
    channelId: Id,
    threadTs: z.string().regex(/^\d+\.\d+$/),
    messageTs: z.string().regex(/^\d+\.\d+$/),
    mode: z.enum(["chat", "project"]),
    projectId: Id.nullable(),
    text: z.string().max(40000),
    operation: z.enum(["message", "stop", "steer"]),
    /**
     * Trusted relay metadata. Absent keeps the original behavior: a direct message event
     * from a person. Reactions, edited history and Bot/app authors must never drive a turn.
     */
    source: z.enum(["message", "reaction", "edit"]).optional(),
    actorKind: z.enum(["user", "bot", "app"]).optional(),
    /** False when the relay saw an unmentioned channel message. Absent keeps old behavior. */
    mentioned: z.boolean().optional(),
    expiresAt: z.string().datetime({ offset: true }),
    // Sent only to a host that advertises them (SLACK_HOST_FEATURES). Keep these last: the
    // replay fingerprint of older receipts depends on the order of the fields above.
    /** Other people in the channel, for tagging and for knowing who is away. Context only. */
    teammates: z
      .array(
        z
          .object({ id: Id, name: z.string().min(1).max(80), away: z.boolean().optional() })
          .strict(),
      )
      .max(20)
      .optional(),
    /** The sender's edits of earlier messages in this conversation. Never a turn of their own. */
    edits: z
      .array(
        z
          .object({ messageTs: z.string().regex(/^\d+\.\d+$/), text: z.string().max(4000) })
          .strict(),
      )
      .max(10)
      .optional(),
  })
  .strict();
export type SlackInboundJob = z.infer<typeof SlackInboundJobSchema>;
export type SlackJobStatus =
  | "working"
  | "completed"
  | "needs_input"
  | "failed"
  | "canceled"
  | "denied";
export interface SlackHostResult {
  connectionId: string;
  jobId: string;
  status: SlackJobStatus;
  text: string;
  agentId?: string;
  workspaceId?: string;
  /** The Bot to post as. The transport drops it for a relay that does not take it. */
  botName?: string;
}
/**
 * What this host can take from a newer relay. It travels in a request header, which an older
 * relay ignores; a newer relay answers with the features it has in the poll response.
 */
export const SLACK_HOST_FEATURES = ["bot-name", "dm-flat", "teammates", "edits"] as const;
export type SlackRelayFeature = (typeof SLACK_HOST_FEATURES)[number];
export interface SlackOutputDelivery {
  delivery: "sent" | "pending" | "unknown" | "denied";
}
export interface SlackHostTransport {
  configure(connection: SlackAgentConnectionConfig, signal: AbortSignal): Promise<void>;
  revoke(connection: SlackAgentConnectionConfig, signal: AbortSignal): Promise<void>;
  poll(connection: SlackAgentConnectionConfig, signal: AbortSignal): Promise<SlackInboundJob[]>;
  /**
   * Poll that asks the broker for stop requests only, used while the host drains so a Slack /stop
   * is still seen. A broker that ignores the request may still lease a message; the host then
   * answers it with the send-again notice rather than dropping it silently.
   */
  pollStops?(
    connection: SlackAgentConnectionConfig,
    signal: AbortSignal,
  ): Promise<SlackInboundJob[]>;
  result(
    connection: SlackAgentConnectionConfig,
    result: SlackHostResult,
    signal: AbortSignal,
  ): Promise<SlackOutputDelivery>;
  /** Whether the relay's last poll answer offered a feature. Missing means an older relay. */
  supports?(connection: SlackAgentConnectionConfig, feature: SlackRelayFeature): boolean;
}
export interface SlackConversation {
  agentId: string;
  workspaceId: string;
}
/** Trusted adapter callback; the canonical owner computes these identities before creation. */
export interface SlackChatPreparation {
  connection: SlackAgentConnectionConfig;
  job: SlackInboundJob;
  creationKey: string;
  target: SlackConversation;
  principalId: string;
  signal: AbortSignal;
}
export interface SlackChatToolAdmission {
  prepare(context: SlackChatPreparation): Promise<{ model: string } | null>;
  admit(context: SlackChatPreparation): Promise<void>;
  authorize(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
  ): Promise<boolean>;
}
/** Lets a running turn ask its author for approval in the same Slack thread (ADR-0195). */
export interface SlackRunInteraction {
  requestApproval(input: {
    title: string;
    detail: string;
    /** The detail leaves something out, so this request can only be denied from chat. */
    denyOnly?: boolean;
    scopes?: readonly ApprovalScope[];
    stillPending?: () => boolean;
  }): Promise<ApprovalPromptStatus>;
}
export type SlackSteerOutcome =
  | "steered"
  | "inactive"
  | "busy"
  | "pending_permission"
  | "unsupported";
export interface SlackExecution {
  supportsChat(provider: string): boolean;
  /** True when the provider is a subscription sign-in that must not answer other people. */
  /** Reuses the existing resource owner, including active project/workspace checks. */
  authorize(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation?: SlackConversation,
  ): Promise<boolean>;
  /** Stable creation identity; an uncertain create must be inspected, never blindly retried. */
  create(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    key: string,
    signal: AbortSignal,
  ): Promise<SlackConversation>;
  run(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
    signal: AbortSignal,
    assertLive: () => void,
    onSubmitted?: () => void,
    interaction?: SlackRunInteraction,
  ): Promise<{
    status: "completed" | "needs_input" | "canceled";
    text: string;
    /** Set when a named Bot answered. `plainText` is `text` without the Bot's name prefix. */
    botName?: string;
    plainText?: string;
  }>;
  /** The Bot that will answer, so the first message of a turn is already under its name. */
  replyBot?(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
  ): Promise<string | undefined>;
  /** What a direct-message conversation belongs to; a change starts a new conversation. */
  conversationScope?(connection: SlackAgentConnectionConfig, job: SlackInboundJob): Promise<string>;
  /** False only when a saved conversation is gone for good. Missing means it still exists. */
  exists?(conversation: SlackConversation): Promise<boolean>;
  cancel(conversation: SlackConversation, expectedJobId?: string): Promise<void>;
  /**
   * Redirect the exact active turn started by `targetJobId`. Optional for older adapters: a
   * missing implementation fails closed and never starts a new turn. Never approves permissions.
   */
  steer?(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
    targetJobId: string,
    signal: AbortSignal,
    assertLive: () => void,
  ): Promise<SlackSteerOutcome>;
  /**
   * Whether this authorized message should start a turn. Called before any "working" output.
   * Missing means reply as before; an implementation must fail closed (false) on any error.
   */
  shouldReply?(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
    signal: AbortSignal,
  ): Promise<boolean>;
}
export class SlackHostError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "SlackHostError";
  }
}
