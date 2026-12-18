import { z } from "zod";
import type { AmbleRegisterTool } from "../../agent-tools/amble-tool-metadata/index.js";
import {
  DEFAULT_INTENT_COOLDOWN_SECONDS,
  DEFAULT_INTENT_EXPIRY_MS,
  DEFAULT_INTENT_MAX_FIRES,
  INTENT_DESCRIPTION_MAX_CHARS,
  INTENT_KEYWORD_MAX_CHARS,
  INTENT_KEYWORD_MAX_COUNT,
  StandingIntentStatusSchema,
  encodeChannelScope,
  encodeSenderScope,
} from "./model.js";
import { StandingIntentError } from "./store.js";
import type { StandingIntentHost } from "./host.js";

/** Integers, or digit strings a model may send for them. Fractions and negatives are refused. */
const integer = (minimum: number) =>
  z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().safe().min(minimum))
    .optional();

const GUIDANCE =
  "The system adds the reminder to the reply automatically when it triggers. Do not deliver it early or cancel it unless the person asks.";

const schema = z.strictObject({
  action: z.enum(["create", "list", "cancel"]),
  description: z.string().trim().min(1).max(INTENT_DESCRIPTION_MAX_CHARS).optional(),
  triggerKeywords: z
    .array(z.string().trim().min(1).max(INTENT_KEYWORD_MAX_CHARS))
    .min(1)
    .max(INTENT_KEYWORD_MAX_COUNT)
    .optional(),
  scope: z.enum(["conversation", "channel", "anywhere"]).optional(),
  senderScope: z.enum(["sender", "anyone"]).optional(),
  expiresAt: z.string().max(40).optional(),
  maxFires: integer(1),
  cooldownSeconds: integer(0),
  id: z.string().trim().min(1).max(200).optional(),
  status: StandingIntentStatusSchema.optional(),
});

const text = (value: unknown, isError = false) => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
  structuredContent: value,
  ...(isError ? { isError: true } : {}),
});
const refuse = (code: string, message: string) => text({ code, message }, true);

/**
 * `standing_intent`: create, list or cancel an event-conditioned reminder. It acts only for the
 * person whose chat message the agent is answering right now, in that Bot's (or connection's)
 * own store: a message in a connected chat, or their own message in an in-app Bot chat. It runs
 * under the same permission the other Amble tools carry; an ordinary chat, a schedule or another bot has no chat identity and is refused. It never reaches another person's
 * intents.
 */
export function registerStandingIntentTools(
  scope: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
  host: StandingIntentHost | undefined,
  register: AmbleRegisterTool,
  now: () => number = Date.now,
) {
  if ((!scope.callerAgentId && !scope.agentSchemas) || scope.voiceOnly || !host) return;
  const agentId = scope.callerAgentId;
  register(
    "standing_intent",
    {
      title: "Standing intents",
      description:
        "Remember something to bring up when a future topic appears in this chat, for the person you are talking to. " +
        "action=create needs description (what to remind them of) and triggerKeywords (words that must appear; every word of one entry must appear). " +
        "Optional: scope (conversation = this chat, channel = this whole connection, anywhere = all chats of this Bot; default channel), " +
        "senderScope (sender = only this person, anyone; default sender), expiresAt (future ISO 8601; default 90 days), " +
        "maxFires (default 3), cooldownSeconds (default 86400). " +
        "action=list shows the intents you may see (optional status). action=cancel needs id. " +
        "This is not a clock schedule: for a time, use a schedule. " +
        GUIDANCE,
      inputSchema: schema,
    },
    async (raw) => {
      const caller = host.callerFor(agentId);
      if (!caller)
        return refuse(
          "STANDING_INTENT_NO_CHAT",
          "Standing intents are created from a chat conversation. Ask from the chat the reminder is for.",
        );
      const parsed = schema.safeParse(raw);
      if (!parsed.success)
        return refuse("STANDING_INTENT_INVALID", "A value is missing or out of range.");
      const input = parsed.data;
      const creatorSender = encodeSenderScope({
        provider: caller.provider,
        accountId: caller.accountId,
        senderId: caller.senderId,
      });
      try {
        if (input.action === "list")
          return text({
            intents: await host.store.list({
              ownerKey: caller.ownerKey,
              creatorSender,
              status: input.status,
            }),
          });
        if (input.action === "cancel") {
          if (!input.id) return refuse("STANDING_INTENT_INVALID", "id is required.");
          const intent = await host.store.cancel({
            ownerKey: caller.ownerKey,
            id: input.id,
            creatorSender,
          });
          return text({ cancelled: intent !== null, intent });
        }
        if (!input.description || !input.triggerKeywords)
          return refuse("STANDING_INTENT_INVALID", "description and triggerKeywords are required.");
        const nowMs = now();
        let expiresAt = nowMs + DEFAULT_INTENT_EXPIRY_MS;
        if (input.expiresAt !== undefined) {
          expiresAt = Date.parse(input.expiresAt);
          if (!Number.isFinite(expiresAt) || expiresAt <= nowMs)
            return refuse("STANDING_INTENT_INVALID", "expiresAt must be a future ISO 8601 time.");
        }
        const scopeChoice = input.scope ?? "channel";
        const intent = await host.store.create({
          ownerKey: caller.ownerKey,
          description: input.description,
          triggerKeywords: [...new Set(input.triggerKeywords.map((k) => k.toLowerCase()))],
          channelScope:
            scopeChoice === "anywhere"
              ? null
              : encodeChannelScope({
                  scope: scopeChoice,
                  provider: caller.provider,
                  accountId: caller.accountId,
                  conversationId: caller.channelId,
                }),
          senderScope:
            (input.senderScope ?? "sender") === "anyone"
              ? null
              : encodeSenderScope({
                  provider: caller.provider,
                  accountId: caller.accountId,
                  senderId: caller.senderId,
                }),
          creatorSender,
          expiresAt,
          maxFires: input.maxFires ?? DEFAULT_INTENT_MAX_FIRES,
          cooldownSeconds: input.cooldownSeconds ?? DEFAULT_INTENT_COOLDOWN_SECONDS,
          sourceAgentId: agentId ?? null,
        });
        return text({ intent, message: `Intent is armed. ${GUIDANCE}` });
      } catch (error) {
        const code =
          error instanceof StandingIntentError ? error.code : "STANDING_INTENT_UNAVAILABLE";
        return refuse(code, code);
      }
    },
  );
}
