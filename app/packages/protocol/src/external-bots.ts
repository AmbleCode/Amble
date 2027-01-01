// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

const Id = z.string().min(1).max(160);
const RequestId = z.string().min(1).max(200);
const Vendor = z.enum([
  "grok-bot",
  "chatgpt",
  "gemini",
  "muse",
  "claude-duet",
  "claude-code-routine",
  "other",
]);
export type HostedProviderVendor = z.infer<typeof Vendor>;
export const HOSTED_CHAT_MESSAGE_LIMIT = 16000;
const HostedChatId = z.uuid();
const HttpsUrl = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && !url.hash;
    } catch {
      return false;
    }
  }, "Expected an HTTPS URL.");
const WakeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("grok-routine-webhook"),
    url: HttpsUrl,
    token: z.string().min(8).max(4096),
  }),
  z.object({
    kind: z.literal("claude-code-routine"),
    fireUrl: HttpsUrl,
    token: z.string().min(8).max(4096),
  }),
]);

/**
 * Owner-only management of external (hosted) Bots. The shared connector surface
 * is /api/external-bots/connector; these messages only configure the local
 * daemon and never carry the connector's incoming Bot credentials.
 */
export const ExternalBotsRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({
    action: z.literal("configure"),
    enabled: z.boolean(),
    publicBaseUrl: z.string().max(2048).nullable().optional(),
    // COMPAT(connectorTunnels): added in Amble 0.2.10; null means the owner's own address.
    tunnelProviderId: z.string().min(1).max(256).nullable().optional(),
  }),
  z.object({ action: z.literal("list_bots") }),
  z.object({
    action: z.literal("create_bot"),
    name: z.string().trim().min(1).max(80),
    vendor: Vendor,
    instructions: z.string().max(16000).optional(),
  }),
  z.object({ action: z.literal("remove_bot"), botId: Id }),
  z.object({ action: z.literal("rotate_tokens"), botId: Id }),
  z.object({ action: z.literal("revoke_credentials"), botId: Id }),
  z.object({
    action: z.literal("set_paused"),
    botId: Id.nullable(),
    paused: z.boolean(),
  }),
  z.object({
    action: z.literal("set_wake"),
    botId: Id,
    wake: WakeSchema.nullable(),
  }),
  z.object({
    action: z.literal("set_next_check_in"),
    botId: Id,
    nextCheckInAt: z.string().datetime().nullable(),
  }),
  z.object({
    action: z.literal("assign_task"),
    botId: Id,
    title: z.string().trim().min(1).max(200),
    instructions: z.string().trim().min(1).max(16000),
  }),
  z.object({ action: z.literal("list_tasks"), botId: Id.optional() }),
  z.object({ action: z.literal("list_hosted_chats") }),
  z.object({ action: z.literal("read_hosted_chat"), botId: Id, chatId: HostedChatId.nullable() }),
  z.object({
    action: z.literal("send_hosted_message"),
    botId: Id,
    chatId: HostedChatId,
    messageId: HostedChatId,
    text: z.string().trim().min(1).max(HOSTED_CHAT_MESSAGE_LIMIT),
  }),
  z.object({ action: z.literal("list_questions"), botId: Id.optional() }),
  z.object({ action: z.literal("needs_you") }),
  z.object({
    action: z.literal("answer_question"),
    questionId: Id,
    answer: z.string().trim().min(1).max(4000),
  }),
  z.object({ action: z.literal("cancel_question"), questionId: Id }),
]);
export type ExternalBotsRequest = z.infer<typeof ExternalBotsRequestSchema>;

export const ExternalBotsRequestMessageSchema = z.object({
  type: z.literal("external-bots.request"),
  requestId: RequestId,
  request: ExternalBotsRequestSchema,
});

export type ExternalBotsError =
  | "EXTERNAL_BOTS_DENIED"
  | "EXTERNAL_BOTS_INVALID"
  | "EXTERNAL_BOTS_LIMIT"
  | "EXTERNAL_BOTS_NOT_FOUND"
  | "EXTERNAL_BOTS_CONFLICT"
  | "EXTERNAL_BOTS_UNAVAILABLE";

export const ExternalBotsResponseMessageSchema = z.object({
  type: z.literal("external-bots.response"),
  payload: z.object({
    requestId: RequestId,
    result: z.unknown().nullable(),
    error: z
      .enum([
        "EXTERNAL_BOTS_DENIED",
        "EXTERNAL_BOTS_INVALID",
        "EXTERNAL_BOTS_LIMIT",
        "EXTERNAL_BOTS_NOT_FOUND",
        "EXTERNAL_BOTS_CONFLICT",
        "EXTERNAL_BOTS_UNAVAILABLE",
      ])
      .nullable(),
  }),
});
