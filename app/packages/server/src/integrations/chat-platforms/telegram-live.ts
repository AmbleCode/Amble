/**
 * What a Telegram chat sees while a turn runs: the typing indicator, one message that is edited in
 * place, and a Stop button on it. Portions Copyright (c) 2026 enyonee (MIT): the typing refresh,
 * the throttled edit of one message and the Stop button follow `server/turn/stream.ts` in
 * enyonee/paseo-telegram. The TypeScript is original.
 *
 * It shows only text the host hands it (already redacted), never tool calls, commands or files.
 */
import { randomBytes } from "node:crypto";
import type { ChannelProgress } from "../../features/chat-agents/channel-agent/index.js";
import type { TelegramCall } from "./telegram-prompts.js";

export const TELEGRAM_STOP_ACTION = "amble-stop";
export const WORKING_TEXT = "Working…";
export const ENDED_WITHOUT_REPLY = "This turn ended without a reply. Open Amble to check it.";
export const STOP_ENDED_NOTICE = "That request has already ended.";
/** Telegram clears the indicator after about five seconds. */
const TYPING_MS = 4_000;
const LIVE_LIMIT = 1_500;

export interface TelegramLiveTimings {
  /** A turn that answers faster than this gets no extra message. */
  placeholderMs: number;
  editMs: number;
}
/** Telegram allows about twenty messages a minute in a group, edits included. */
export const telegramLiveTimings = (privateChat: boolean): TelegramLiveTimings => ({
  placeholderMs: 2_500,
  editMs: privateChat ? 1_500 : 3_500,
});

export interface TelegramStopRequest {
  chatId: string;
  userId: string;
  stop(): Promise<void>;
}
export type TelegramStopRegistry = Map<string, TelegramStopRequest>;

export interface TelegramLiveMessage extends ChannelProgress {
  /**
   * Puts the answer's first part into the live message. False when there is no live message (or it
   * could not be edited) and the caller must send it as usual.
   */
  settle(text: string): Promise<boolean>;
}

export function createTelegramLiveMessage(options: {
  call: TelegramCall;
  chatId: string;
  userId: string;
  /** `message_thread_id` / direct-messages topic of the conversation. */
  route: Record<string, unknown>;
  anchorMessageId?: number;
  stops: TelegramStopRegistry;
  stop(): Promise<void>;
  signal: AbortSignal;
  timings: TelegramLiveTimings;
}): TelegramLiveMessage {
  const { call, chatId, timings } = options;
  const token = randomBytes(8).toString("hex");
  const keyboard = {
    inline_keyboard: [
      [{ text: "Stop", callback_data: `chat:{"a":"${TELEGRAM_STOP_ACTION}","v":"${token}"}` }],
    ],
  };
  options.stops.set(token, { chatId, userId: options.userId, stop: options.stop });
  let render: (() => string) | undefined;
  let messageId: number | undefined;
  let shown = "";
  let settled = false;
  let editTimer: ReturnType<typeof setTimeout> | undefined;
  /** Every send and edit runs in order, so a late edit can never overwrite the answer. */
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task);
    queue = next.catch(() => undefined);
    return next;
  };
  const current = () => {
    const text = render?.().trim() ?? "";
    if (!text) return WORKING_TEXT;
    return text.length > LIVE_LIMIT ? `${text.slice(0, LIVE_LIMIT)} …` : text;
  };
  const typing = () =>
    void call("sendChatAction", { chat_id: chatId, ...options.route, action: "typing" }).catch(
      () => undefined,
    );
  typing();
  const typingTimer = setInterval(typing, TYPING_MS);
  const placeholderTimer = setTimeout(() => {
    void enqueue(async () => {
      if (settled) return;
      const text = current();
      const sent = (await call("sendMessage", {
        chat_id: chatId,
        ...options.route,
        ...(options.anchorMessageId
          ? {
              reply_parameters: {
                message_id: options.anchorMessageId,
                allow_sending_without_reply: true,
              },
            }
          : {}),
        text,
        reply_markup: keyboard,
      })) as { message_id?: unknown } | undefined;
      if (typeof sent?.message_id !== "number") return;
      messageId = sent.message_id;
      shown = text;
      schedule();
    }).catch(() => undefined);
  }, timings.placeholderMs);
  function schedule() {
    if (settled || editTimer || messageId === undefined) return;
    editTimer = setTimeout(() => {
      editTimer = undefined;
      void enqueue(async () => {
        const text = current();
        if (settled || text === shown) return;
        await call("editMessageText", {
          chat_id: chatId,
          message_id: messageId,
          text,
          reply_markup: keyboard,
        });
        shown = text;
      }).catch(() => undefined);
    }, timings.editMs);
  }
  /** Stops the indicator and the timers. The live message stays for `settle` or `end`. */
  function halt() {
    settled = true;
    clearInterval(typingTimer);
    clearTimeout(placeholderTimer);
    if (editTimer) clearTimeout(editTimer);
    options.stops.delete(token);
    options.signal.removeEventListener("abort", halt);
  }
  options.signal.addEventListener("abort", halt, { once: true });
  const edit = (text: string) =>
    call("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      reply_markup: { inline_keyboard: [] },
    });
  return {
    update(next) {
      if (settled) return;
      render = next;
      schedule();
    },
    async settle(text) {
      halt();
      return enqueue(async () => {
        if (messageId === undefined) return false;
        const id = messageId;
        try {
          await edit(text);
          messageId = undefined;
          return true;
        } catch {
          // The answer is sent as a new message; the old one must not keep a live button.
          messageId = undefined;
          await call("deleteMessage", { chat_id: chatId, message_id: id }).catch(() => undefined);
          return false;
        }
      });
    },
    async end(note) {
      halt();
      await enqueue(async () => {
        if (messageId === undefined) return;
        const partial = shown === WORKING_TEXT ? "" : `${shown}\n\n`;
        await edit(`${partial}${note ?? ENDED_WITHOUT_REPLY}`);
        messageId = undefined;
      }).catch(() => undefined);
    },
  };
}
