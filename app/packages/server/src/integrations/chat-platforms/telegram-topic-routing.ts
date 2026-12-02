import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../server/private-files.js";
import { isPrivateTelegramChat } from "./telegram-topics.js";

/**
 * Telegram topic routing. Portions Copyright (c) 2025 Nous Research (MIT):
 * a client-created topic's
 * thread-less opener follows the topic, and thread arguments for a send (
 * `ensure_dm_topic`, `rename_dm_topic`) and `telegram_dm_topic_send.py`. The TypeScript is original.
 */

/** A thread-less message sent within this long of the creation (or of the last adopted one) follows it. */
export const TOPIC_FOLLOW_SECONDS = 5;
const MAX_PENDING = 256;
const RECORD_TTL_MS = 600_000;
const MAX_DECISIONS = 4_096;

export interface TopicFollowInput {
  chatId: string;
  messageId: number;
  userId: string;
  /** Telegram's send stamp in whole seconds; an edit keeps its message's original value. */
  sentAt: number;
  /** The topic the message arrived in, if any. */
  threadId?: number | undefined;
  /** The message carries a `forum_topic_created` service field. */
  createdTopic: boolean;
  /** The creator is a bot, or not an approved sender: such a creation is never recorded. */
  trusted: boolean;
}

/**
 * Remembers a topic the person just created in a private chat so the thread-less opener that
 * Telegram clients sometimes send afterwards lands in that topic. Adoption follows time and per-chat
 * order, never message-id adjacency (private-chat ids come from one sequence shared by every chat).
 * Each message is decided once, in arrival order, and the decision is reused.
 */
export function createTopicFollow(options?: { now?: () => number }) {
  const now = options?.now ?? Date.now;
  const pending = new Map<string, { threadId: string; sentAt: number; seen: number }>();
  const decided = new Map<string, string | undefined>();
  function decide(input: TopicFollowInput): string | undefined {
    const key = `${input.chatId}\u0000${input.userId}`;
    const t = now();
    if (input.createdTopic) {
      if (input.threadId === undefined || !input.trusted) return undefined;
      for (const [stale, record] of pending)
        if (t - record.seen > RECORD_TTL_MS) pending.delete(stale);
      while (pending.size >= MAX_PENDING) {
        const oldest = [...pending.entries()].sort((a, b) => a[1].seen - b[1].seen)[0];
        if (!oldest) break;
        pending.delete(oldest[0]);
      }
      pending.set(key, { threadId: String(input.threadId), sentAt: input.sentAt, seen: t });
      return undefined;
    }
    const record = pending.get(key);
    // An edit of a message sent before the creation stays where it lived.
    if (!record || input.sentAt < record.sentAt) return undefined;
    pending.delete(key);
    if (input.threadId !== undefined || input.sentAt - record.sentAt > TOPIC_FOLLOW_SECONDS)
      return undefined;
    pending.set(key, { threadId: record.threadId, sentAt: input.sentAt, seen: t });
    return record.threadId;
  }
  return {
    /** The adopted topic id for a thread-less follower in a private chat, else undefined. */
    admit(input: TopicFollowInput): string | undefined {
      if (!isPrivateTelegramChat(input.chatId)) return undefined;
      const ident = `${input.chatId}:${input.messageId}`;
      if (!decided.has(ident)) {
        while (decided.size >= MAX_DECISIONS) decided.delete(decided.keys().next().value!);
        decided.set(ident, decide(input));
      }
      return decided.get(ident);
    },
  };
}
export type TopicFollow = ReturnType<typeof createTopicFollow>;

export interface TelegramSendRoute {
  message_thread_id?: number;
  direct_messages_topic_id?: number;
}
/**
 * Where a send goes. A forum topic is `message_thread_id`. A channel's direct-messages topic is the
 * native `direct_messages_topic_id`, used only when no thread resolves and never in a private chat:
 * the Bot API honours it only in a channel's DM supergroup and sends a private chat's message to the
 * root without saying so.
 */
export function telegramSendRoute(input: {
  chatId: string;
  messageThreadId?: number | undefined;
  directMessagesTopicId?: number | undefined;
}): TelegramSendRoute {
  if (input.messageThreadId) return { message_thread_id: input.messageThreadId };
  if (input.directMessagesTopicId && !isPrivateTelegramChat(input.chatId))
    return { direct_messages_topic_id: input.directMessagesTopicId };
  return {};
}
/** The channel DM-supergroup topic a Bot API message belongs to, from its metadata alone. */
export function directMessagesTopicOf(raw: unknown): number | undefined {
  const topic = (raw as { direct_messages_topic?: { topic_id?: unknown } } | null)
    ?.direct_messages_topic?.topic_id;
  return typeof topic === "number" && Number.isSafeInteger(topic) && topic > 0 ? topic : undefined;
}

const StoreSchema = z
  .object({
    chats: z.record(z.string(), z.record(z.string(), z.number().int().positive())),
  })
  .strict();
export type TopicCall = (method: string, params: Record<string, unknown>) => Promise<unknown>;
export type TopicResult =
  | { ok: true; threadId: number; created: boolean }
  | { ok: false; code: string };
const cleanName = (value: string) => {
  const name = Array.from(value, (char) => {
    const code = char.codePointAt(0)!;
    return code <= 0x1f || code === 0x7f ? " " : char;
  })
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
  return name.length >= 1 && name.length <= 128 ? name : undefined;
};

async function loadTopicStore(file: string): Promise<z.infer<typeof StoreSchema>> {
  const info = await stat(file).catch(() => undefined);
  if (!info || info.size > 1_048_576) return { chats: {} };
  try {
    return StoreSchema.parse(JSON.parse(await readFile(file, "utf8")));
  } catch {
    return { chats: {} };
  }
}

/**
 * Forum topics the bot created, remembered per chat so a restart reuses them.
 * Telegram has no list-topics call, so a name that already
 * exists but is not in the store is reported, never guessed.
 */
export async function createTelegramTopicStore(options: { file: string; call: TopicCall }) {
  const store = await loadTopicStore(options.file);
  const persist = () => writePrivateFileAtomicSync(options.file, `${JSON.stringify(store)}\n`);
  const failure = (error: unknown): string => {
    const text = (error instanceof Error ? error.message : String(error)).toLowerCase();
    if (text.includes("topic_name_duplicate") || text.includes("already"))
      return "CHANNEL_TELEGRAM_TOPIC_EXISTS";
    if (text.includes("not a forum") || text.includes("forums_disabled"))
      return "CHANNEL_TELEGRAM_TOPICS_DISABLED";
    return "CHANNEL_TELEGRAM_TOPIC_FAILED";
  };
  return {
    list(chatId: string): Record<string, number> {
      return { ...store.chats[chatId] };
    },
    /** Every remembered topic, for the owner's screen (at most 500). */
    all(): { chatId: string; name: string; threadId: number }[] {
      return Object.entries(store.chats)
        .flatMap(([chatId, names]) =>
          Object.entries(names).map(([name, threadId]) => ({ chatId, name, threadId })),
        )
        .slice(0, 500);
    },
    async ensure(chatId: string, rawName: string, forceCreate = false): Promise<TopicResult> {
      const name = cleanName(rawName);
      if (!name || !/^-?[0-9]{1,20}$/u.test(chatId))
        return { ok: false, code: "CHANNEL_TELEGRAM_TOPIC_INVALID" };
      const known = store.chats[chatId]?.[name];
      if (known && !forceCreate) return { ok: true, threadId: known, created: false };
      try {
        const topic = (await options.call("createForumTopic", {
          chat_id: Number(chatId),
          name,
        })) as { message_thread_id?: unknown } | undefined;
        const threadId = topic?.message_thread_id;
        if (typeof threadId !== "number" || !Number.isSafeInteger(threadId) || threadId <= 0)
          return { ok: false, code: "CHANNEL_TELEGRAM_TOPIC_FAILED" };
        (store.chats[chatId] ??= {})[name] = threadId;
        persist();
        return { ok: true, threadId, created: true };
      } catch (error) {
        return { ok: false, code: failure(error) };
      }
    },
    async rename(chatId: string, threadId: number, rawName: string): Promise<TopicResult> {
      const name = cleanName(rawName);
      if (!name || !Number.isSafeInteger(threadId) || threadId <= 0)
        return { ok: false, code: "CHANNEL_TELEGRAM_TOPIC_INVALID" };
      try {
        await options.call("editForumTopic", {
          chat_id: Number(chatId),
          message_thread_id: threadId,
          name,
        });
        const names = (store.chats[chatId] ??= {});
        for (const [old, id] of Object.entries(names)) if (id === threadId) delete names[old];
        names[name] = threadId;
        persist();
        return { ok: true, threadId, created: false };
      } catch (error) {
        return { ok: false, code: failure(error) };
      }
    },
    /** A topic Telegram says is gone: stop reusing its id. */
    forget(chatId: string, threadId: number) {
      const names = store.chats[chatId];
      if (!names) return;
      for (const [name, id] of Object.entries(names)) if (id === threadId) delete names[name];
      persist();
    },
  };
}
export type TelegramTopicStore = Awaited<ReturnType<typeof createTelegramTopicStore>>;
