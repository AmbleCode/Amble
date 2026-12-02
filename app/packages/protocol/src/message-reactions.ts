import { z } from "zod";

// COMPAT(messageReactions, ADR-0361): added in Amble 0.2.3. A host without the flag advertises
// nothing and receives no request; a client without it never sends one, so it is never sent
// `agent.reactions.changed` either. Retain the gate until the supported host floor includes it.

/** The reactions a person or an agent can use. A host refuses anything else. */
export const MESSAGE_REACTION_EMOJI = ["👍", "👎", "❤️", "😂", "😮", "😢"] as const;

const requestId = z.string();
const agentId = z.string().min(1);

export const MessageReactionSchema = z.object({
  /** The timeline message the reaction is on. */
  messageId: z.string(),
  emoji: z.string(),
  /** "person" or "agent". A string so a later author kind does not break older clients. */
  by: z.string(),
  at: z.string(),
});

export const MessageReactionsGetRequestSchema = z.object({
  type: z.literal("agent.reactions.get.request"),
  requestId,
  agentId,
});

export const MessageReactionsSetRequestSchema = z.object({
  type: z.literal("agent.reactions.set.request"),
  requestId,
  agentId,
  messageId: z.string().min(1).max(512),
  /** Null takes the person's reaction back. */
  emoji: z.string().max(16).nullable(),
});

// Named schema types keep the host's outbound message union within what the compiler can
// serialize (TS7056).
type Message<Type extends string, Payload extends z.ZodType> = z.ZodObject<
  { type: z.ZodLiteral<Type>; payload: Payload },
  z.core.$strip
>;

const responsePayload = z.object({
  requestId: z.string(),
  agentId: z.string(),
  reactions: z.array(MessageReactionSchema),
  error: z.string().nullable(),
});

export interface MessageReactionsGetResponseSchemaType extends Message<
  "agent.reactions.get.response",
  typeof responsePayload
> {}
export const MessageReactionsGetResponseSchema: MessageReactionsGetResponseSchemaType = z.object({
  type: z.literal("agent.reactions.get.response"),
  payload: responsePayload,
});

export interface MessageReactionsSetResponseSchemaType extends Message<
  "agent.reactions.set.response",
  typeof responsePayload
> {}
export const MessageReactionsSetResponseSchema: MessageReactionsSetResponseSchemaType = z.object({
  type: z.literal("agent.reactions.set.response"),
  payload: responsePayload,
});

/** Sent only to a session that has asked for this agent's reactions. */
const changedPayload = z.object({
  agentId: z.string(),
  reactions: z.array(MessageReactionSchema),
});

export interface MessageReactionsChangedSchemaType extends Message<
  "agent.reactions.changed",
  typeof changedPayload
> {}
export const MessageReactionsChangedSchema: MessageReactionsChangedSchemaType = z.object({
  type: z.literal("agent.reactions.changed"),
  payload: changedPayload,
});

export type MessageReaction = z.infer<typeof MessageReactionSchema>;
export type MessageReactionEmoji = (typeof MESSAGE_REACTION_EMOJI)[number];
