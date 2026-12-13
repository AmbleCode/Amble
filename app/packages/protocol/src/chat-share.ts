// RETIRED: the chat code. Nothing sends or handles these messages any more. The schemas stay so an
// older app or computer that still sends or lists them is parsed rather than refused (wire
// compatibility); View only shared chat links replace the feature (app/docs/shared-chat.md).
// Chat share RPC (Amble-owned).
// Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

export const ChatShareCreateRequestMessageSchema = z.object({
  type: z.literal("chat.share.create.request"),
  agentId: z.string(),
  ttlMinutes: z.number().int().optional(),
  // Also keep an encrypted copy on the account's service so a computer that was never
  // paired can read it. Off unless the person turns it on; needs a signed-in account.
  hosted: z.boolean().optional(),
  requestId: z.string(),
});

export const ChatShareListRequestMessageSchema = z.object({
  type: z.literal("chat.share.list_shares.request"),
  agentId: z.string(),
  requestId: z.string(),
});

export const ChatShareRevokeRequestMessageSchema = z.object({
  type: z.literal("chat.share.revoke.request"),
  agentId: z.string(),
  shareId: z.string(),
  requestId: z.string(),
});

export const ChatShareSummarySchema = z.object({
  id: z.string(),
  createdAt: z.number(),
  expiresAt: z.number(),
  reads: z.number().int().nonnegative(),
  maxReads: z.number().int().nonnegative(),
  lastReadAt: z.number().nullable(),
  hosted: z.boolean().optional(),
});

export const ChatShareCreateResponseMessageSchema = z.object({
  type: z.literal("chat.share.create.response"),
  payload: z.object({
    requestId: z.string(),
    agentId: z.string(),
    // Shown once: the host keeps only a digest, so a lost code means sharing again.
    code: z.string().nullable(),
    share: ChatShareSummarySchema.nullable(),
    error: z.string().nullable(),
  }),
});

export const ChatShareListResponseMessageSchema = z.object({
  type: z.literal("chat.share.list_shares.response"),
  payload: z.object({
    requestId: z.string(),
    agentId: z.string(),
    shares: z.array(ChatShareSummarySchema),
    error: z.string().nullable(),
  }),
});

export const ChatShareRevokeResponseMessageSchema = z.object({
  type: z.literal("chat.share.revoke.response"),
  payload: z.object({
    requestId: z.string(),
    agentId: z.string(),
    revoked: z.boolean(),
    error: z.string().nullable(),
  }),
});

export type ChatShareSummary = z.infer<typeof ChatShareSummarySchema>;
export type ChatShareCreateResponseMessage = z.infer<typeof ChatShareCreateResponseMessageSchema>;
export type ChatShareListResponseMessage = z.infer<typeof ChatShareListResponseMessageSchema>;
export type ChatShareRevokeResponseMessage = z.infer<typeof ChatShareRevokeResponseMessageSchema>;
