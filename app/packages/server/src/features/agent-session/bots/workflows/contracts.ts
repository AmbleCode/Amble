import { z } from "zod";
import { BotSlackBindingSchema } from "@getpaseo/protocol/bot-workflows";
import {
  BotSlackToolGrantSchema,
  type BotSlackToolGrant,
} from "@getpaseo/protocol/bot-slack-tools";
import type {
  SlackAgentConnectionStatus,
  SlackReplyClassifierInput,
} from "../../../chat-agents/slack-agent/index.js";
import type { BotsRuntimeLease } from "../runtime/index.js";
import type { ChannelRoomStore } from "../../../chat-agents/channel-rooms/index.js";

export const MAX_BOT_SLACK_ENROLLMENTS = 1024;
const CreationId = z.string().regex(/^[a-f0-9]{64}$/);
export const BotsSlackToolTargetSchema = z.strictObject({
  agentId: z.string().min(1).max(160),
  workspaceId: z.string().min(1).max(4096),
  principalId: z.string().min(1).max(160),
  connectionId: z.string().min(1).max(160),
  channelId: z.string().min(1).max(160),
  creationId: CreationId,
  revision: z.number().int().positive(),
  dotId: z.string().min(1).max(120),
});
export type BotsSlackToolTarget = z.infer<typeof BotsSlackToolTargetSchema>;
export const StoredBotsSlackBindingSchema = BotSlackBindingSchema.extend({
  ownerId: z.string().min(1).max(512),
  toolGrant: BotSlackToolGrantSchema.optional(),
});
export type BotsSlackToolBinding = z.infer<typeof StoredBotsSlackBindingSchema>;
export interface BotsSlackToolContext {
  target: BotsSlackToolTarget;
  binding: BotsSlackToolBinding;
  grant: BotSlackToolGrant;
  prepared: boolean;
}
export interface BotsSlackToolGrantPorts {
  models(): Promise<Array<{ id: string; label: string }>>;
  validate(
    access: BotsWorkflowsAccess,
    grant: BotSlackToolGrant,
    signal?: AbortSignal,
  ): Promise<void>;
  prepare(context: BotsSlackToolContext, signal: AbortSignal): Promise<void>;
  admit(context: BotsSlackToolContext, signal: AbortSignal): Promise<void>;
  authorize(context: BotsSlackToolContext): Promise<boolean>;
  invalidateAgent(agentId: string): void;
}
export const BotsSlackRetirementSchema = z.strictObject({
  kind: z.enum(["agent", "creation", "binding"]),
  id: z.string().min(1).max(160),
  connectionId: z.string().min(1).max(160),
  channelId: z.string().min(1).max(160),
  revision: z.number().int().positive(),
  managedTools: z.boolean().optional(),
});
export type BotsSlackRetirement = z.infer<typeof BotsSlackRetirementSchema>;

export const BotsWorkflowsStateSchema = z
  .strictObject({
    version: z.literal(1),
    bindings: z.array(StoredBotsSlackBindingSchema).max(256),
    enrollments: z
      .array(
        z.strictObject({
          agentId: z.string().min(1).max(160),
          connectionId: z.string().min(1).max(160),
          channelId: z.string().min(1).max(160),
          revision: z.number().int().positive(),
          creationId: CreationId.optional(),
          workspaceId: z.string().min(1).max(4096).optional(),
          toolTarget: BotsSlackToolTargetSchema.optional(),
        }),
      )
      .max(MAX_BOT_SLACK_ENROLLMENTS),
    /** Written before the existing Slack owner may create a canonical conversation. */
    reservations: z
      .array(
        z.strictObject({
          creationId: CreationId,
          connectionId: z.string().min(1).max(160),
          channelId: z.string().min(1).max(160),
          revision: z.number().int().positive(),
          toolTarget: BotsSlackToolTargetSchema.optional(),
        }),
      )
      .max(MAX_BOT_SLACK_ENROLLMENTS)
      .default([]),
  })
  .refine(
    (state) => state.enrollments.length + state.reservations.length <= MAX_BOT_SLACK_ENROLLMENTS,
  );
export type BotsWorkflowsState = z.infer<typeof BotsWorkflowsStateSchema>;
export interface BotsWorkflowsPersistence {
  load(): Promise<unknown | null>;
  save(state: BotsWorkflowsState): Promise<void>;
  loadRetirement(
    kind: BotsSlackRetirement["kind"],
    id: string,
  ): Promise<BotsSlackRetirement | null>;
  /** Immutable per-ID deny record outside bounded active metadata. Never delete it. */
  retire(record: BotsSlackRetirement): Promise<void>;
  /** The Bot a direct message was last handed to. A display name from the channel's Bots. */
  loadHandoff?(agentId: string): Promise<string | null>;
  saveHandoff?(agentId: string, botName: string): Promise<void>;
}
export interface BotsWorkflowsAccess {
  ownerId: string;
  /** Supplied by authenticated host composition. App-only and Developer are refused. */
  authorize(): Promise<boolean>;
}
export interface BotsWorkflowsPorts {
  persistence: BotsWorkflowsPersistence;
  listSlackConnections(): Promise<SlackAgentConnectionStatus[]>;
  /** Extra Bots a channel answers as, next to its association. */
  rooms?: Pick<ChannelRoomStore, "get">;
  /** Tool-free classifier for channels that opted into replying when a message needs it. */
  classifyReply?(input: SlackReplyClassifierInput): Promise<boolean>;
  runtime?: {
    assertOwnerRunning(ownerId: string): Promise<void>;
    beginAgentOperation(
      agentId: string,
      kind: "tool",
      signal?: AbortSignal,
      ownerId?: string,
    ): Promise<BotsRuntimeLease>;
    beginOwnerOperation(
      ownerId: string,
      kind: "tool",
      signal?: AbortSignal,
    ): Promise<BotsRuntimeLease>;
  };
  now?: () => number;
}
export class BotsWorkflowsError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "BotWorkflowsError";
  }
}
