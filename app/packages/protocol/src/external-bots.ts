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
  z.strictObject({
    kind: z.literal("grok-routine-webhook"),
    url: HttpsUrl,
    token: z.string().min(8).max(4096),
  }),
  z.strictObject({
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
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({
    action: z.literal("configure"),
    enabled: z.boolean(),
    publicBaseUrl: z.string().max(2048).nullable().optional(),
  }),
  z.strictObject({ action: z.literal("list_bots") }),
  z.strictObject({
    action: z.literal("create_bot"),
    name: z.string().trim().min(1).max(80),
    vendor: Vendor,
    instructions: z.string().max(16000).optional(),
  }),
  z.strictObject({ action: z.literal("remove_bot"), botId: Id }),
  z.strictObject({ action: z.literal("rotate_tokens"), botId: Id }),
  z.strictObject({ action: z.literal("revoke_credentials"), botId: Id }),
  z.strictObject({
    action: z.literal("set_paused"),
    botId: Id.nullable(),
    paused: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("set_wake"),
    botId: Id,
    wake: WakeSchema.nullable(),
  }),
  z.strictObject({
    action: z.literal("set_next_check_in"),
    botId: Id,
    nextCheckInAt: z.string().datetime().nullable(),
  }),
  z.strictObject({
    action: z.literal("assign_task"),
    botId: Id,
    title: z.string().trim().min(1).max(200),
    instructions: z.string().trim().min(1).max(16000),
  }),
  z.strictObject({ action: z.literal("list_tasks"), botId: Id.optional() }),
  z.strictObject({ action: z.literal("list_questions"), botId: Id.optional() }),
  z.strictObject({ action: z.literal("needs_you") }),
  z.strictObject({
    action: z.literal("answer_question"),
    questionId: Id,
    answer: z.string().trim().min(1).max(4000),
  }),
  z.strictObject({ action: z.literal("cancel_question"), questionId: Id }),
]);
export type ExternalBotsRequest = z.infer<typeof ExternalBotsRequestSchema>;

export const ExternalBotsRequestMessageSchema = z.strictObject({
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

export const ExternalBotsResponseMessageSchema = z.strictObject({
  type: z.literal("external-bots.response"),
  payload: z.strictObject({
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
