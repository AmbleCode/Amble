import type {
  ChannelPromptInbox,
  ChannelPromptSurface,
} from "../../features/chat-agents/channel-prompts/index.js";
import {
  CHANNEL_CODE_DIAGNOSTICS,
  settledCardText,
} from "../../features/chat-agents/channel-prompts/index.js";
import { readPlatformText } from "./body.js";
import { TELEGRAM_TOPIC_GONE, describesGoneTopic } from "./telegram-topics.js";

/** Action ids carried in Telegram inline-button callbacks (SDK callback format). */
export const TELEGRAM_APPROVE_ACTION = "amble-ok";
export const TELEGRAM_APPROVE_SESSION_ACTION = "amble-ok-s";
export const TELEGRAM_APPROVE_ALWAYS_ACTION = "amble-ok-a";
export const TELEGRAM_DENY_ACTION = "amble-no";

export type TelegramCall = (method: string, body: Record<string, unknown>) => Promise<unknown>;

/**
 * Thin Bot API caller. A failure is a fixed error: the URL carries the bot token and the body
 * may carry text the person typed, so neither is ever placed in an error or log.
 */
export function createTelegramCall(options: {
  token: string;
  fetch: typeof fetch;
  signal: AbortSignal;
}): TelegramCall {
  return async (method, body) => {
    const signal = AbortSignal.any([options.signal, AbortSignal.timeout(15_000)]);
    let gone = false;
    try {
      const response = await options.fetch(
        `https://api.telegram.org/bot${options.token}/${method}`,
        {
          method: "POST",
          redirect: "error",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal,
        },
      );
      const text = await readPlatformText(response, signal);
      const payload = JSON.parse(text) as { ok?: boolean; result?: unknown; description?: unknown };
      if (!response.ok || payload.ok !== true) {
        gone = describesGoneTopic(payload.description);
        throw new Error("rejected");
      }
      return payload.result;
    } catch {
      throw new Error(gone ? TELEGRAM_TOPIC_GONE : CHANNEL_CODE_DIAGNOSTICS.platformFailed);
    }
  };
}

const CODE_HINT =
  "Reply to this message with the code. Amble deletes your reply as soon as it is used, and the agent never sees it.";

/**
 * Telegram prompts for one chat turn: a ForceReply message for codes, inline buttons for
 * approvals. Presentation only; who may answer is decided by the broker's author-bound token.
 */
export function createTelegramPromptSurface(options: {
  call: TelegramCall;
  chatId: string;
  messageThreadId?: number;
  /**
   * In a group, the author's own message that started the turn. The code card replies to it, so the
   * selective ForceReply box opens for the author only (without a target, selective reaches nobody).
   */
  anchorMessageId?: number;
  /** Told each code card's message id, so a late reply to a finished card can be recognised. */
  onCodeCard?: (messageId: number, token: string) => void;
  capabilities?: { code: boolean; approval: boolean };
}): ChannelPromptSurface {
  const messageIds = new Map<string, number>();
  const base = {
    chat_id: options.chatId,
    ...(options.messageThreadId ? { message_thread_id: options.messageThreadId } : {}),
  };
  const remember = (token: string, result: unknown) => {
    const id = (result as { message_id?: unknown } | null)?.message_id;
    if (typeof id === "number") messageIds.set(token, id);
  };
  return {
    capabilities: options.capabilities ?? { code: true, approval: true },
    async sendText(value) {
      // No parse mode: plain text cannot create a mention or a formatting entity.
      await options.call("sendMessage", { ...base, text: value.replaceAll("@", "@\u200b") });
    },
    async sendCodePrompt({ token, label }) {
      const sent = await options.call("sendMessage", {
        ...base,
        ...(options.anchorMessageId
          ? {
              reply_parameters: {
                message_id: options.anchorMessageId,
                allow_sending_without_reply: true,
              },
            }
          : {}),
        text: `${label}\n\n${CODE_HINT}`,
        reply_markup: {
          force_reply: true,
          selective: true,
          input_field_placeholder: "One-time code",
        },
      });
      remember(token, sent);
      const cardId = messageIds.get(token);
      if (cardId !== undefined) options.onCodeCard?.(cardId, token);
    },
    async sendApprovalPrompt({ token, title, detail, scopes, denyOnly }) {
      const data = (action: string) => `chat:${JSON.stringify({ a: action, v: token })}`;
      remember(
        token,
        await options.call("sendMessage", {
          ...base,
          text: `${title}\n\n${detail}`.trim(),
          reply_markup: {
            inline_keyboard: [
              [
                ...(denyOnly
                  ? []
                  : [{ text: "Approve once", callback_data: data(TELEGRAM_APPROVE_ACTION) }]),
                { text: "Deny", callback_data: data(TELEGRAM_DENY_ACTION) },
              ],
              ...(!denyOnly && (scopes.includes("session") || scopes.includes("always"))
                ? [
                    [
                      ...(scopes.includes("session")
                        ? [
                            {
                              text: "For session",
                              callback_data: data(TELEGRAM_APPROVE_SESSION_ACTION),
                            },
                          ]
                        : []),
                      ...(scopes.includes("always")
                        ? [
                            {
                              text: "Always",
                              callback_data: data(TELEGRAM_APPROVE_ALWAYS_ACTION),
                            },
                          ]
                        : []),
                    ],
                  ]
                : []),
            ],
          },
        }),
      );
    },
    async withdraw(token, _reason, outcome) {
      const messageId = messageIds.get(token);
      messageIds.delete(token);
      if (messageId === undefined) return;
      // Rewrite the card into one settled line with no controls, so the thread keeps a record.
      // A card that cannot be edited is deleted instead so no live control stays behind.
      if (outcome) {
        const edited = await options
          .call("editMessageText", {
            chat_id: options.chatId,
            message_id: messageId,
            text: settledCardText(outcome.kind, outcome.status),
            reply_markup: { inline_keyboard: [] },
          })
          .then(
            () => true,
            () => false,
          );
        if (edited) return;
      }
      await options.call("deleteMessage", { chat_id: options.chatId, message_id: messageId });
    },
  };
}

export interface TelegramCodeIntercept {
  prompts: ChannelPromptInbox;
  call: TelegramCall;
  /** Plain-text notice back to the author in the same chat. */
  notify(text: string): Promise<void>;
  onDiagnostic?: (code: string) => void;
}

/**
 * Handles the author's next message while a code prompt is open. The message is deleted and submitted together
 * (filling the page never waits on Telegram flood control); its text is never kept, logged, batched or given to the agent. Authorization
 * (allowlist, channel, author) has already passed in the caller, before this text was read.
 */
export async function interceptTelegramCode(
  deps: TelegramCodeIntercept,
  input: { token: string; userId: string; chatId: string; messageId: number; text: string },
): Promise<void> {
  let deleted = true;
  const removal = deps
    .call("deleteMessage", { chat_id: input.chatId, message_id: input.messageId })
    .then(
      () => undefined,
      () => {
        deleted = false;
      },
    );
  const outcome = await deps.prompts.submitCode({
    token: input.token,
    platform: "telegram",
    userId: input.userId,
    code: input.text,
  });
  await removal;
  const notes: string[] = [];
  if (!deleted) deps.onDiagnostic?.(CHANNEL_CODE_DIAGNOSTICS.messageDeleteFailed);
  if (!deleted)
    notes.push("I could not delete your message with the code. Please delete it yourself.");
  if (outcome === "invalid_code")
    notes.push("That does not look like a code. Please send it again.");
  else if (outcome === "failed") notes.push("I could not use that code on the page.");
  else if (outcome === "ended" || outcome === "not_allowed")
    notes.push("That code request has ended. Nothing was used.");
  else if (outcome === "wrong_author") notes.push("That code request is not yours.");
  if (notes.length) await deps.notify(notes.join(" ")).catch(() => undefined);
}

export const STALE_CARD_NOTICE =
  "That request has ended, or it is from before Amble restarted. Nothing was approved. Ask the agent again if you still need it.";

/**
 * Remembers recent code cards (live or finished) so a reply to one can be recognised. A reply to a
 * card that has since ended or expired must still be deleted and answered with the "ended" notice
 * instead of reaching the agent as chat text (a bounded retired-card record).
 */
export function createCodeCardTracker(max = 512) {
  const cards = new Map<string, { token: string; userId: string }>();
  const key = (chatId: string, messageId: number) => `${chatId}:${messageId}`;
  return {
    record(input: { chatId: string; messageId: number; token: string; userId: string }) {
      cards.set(key(input.chatId, input.messageId), { token: input.token, userId: input.userId });
      if (cards.size > max) cards.delete(cards.keys().next().value!);
    },
    /** The card this author's reply points at, if it is one of ours and theirs. */
    find(chatId: string, replyToMessageId: unknown, userId: string) {
      if (typeof replyToMessageId !== "number") return undefined;
      const card = cards.get(key(chatId, replyToMessageId));
      return card && card.userId === userId ? card.token : undefined;
    },
  };
}
