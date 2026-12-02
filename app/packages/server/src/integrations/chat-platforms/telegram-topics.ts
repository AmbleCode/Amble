import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";

/** Fixed diagnostic: the topic a reply was addressed to no longer exists. */
export const TELEGRAM_TOPIC_GONE = "CHANNEL_TELEGRAM_TOPIC_GONE";

const TOPIC_GONE_MARKERS = [
  "thread not found",
  "topic_deleted",
  "topic not found",
  // A private chat whose direct-messages topic is gone.
  "direct_messages_topic",
];

/**
 * Whether a Bot API failure text says the topic no longer takes messages. A parse, permission or
 * flood error says nothing about the topic and is not matched.
 */
export function describesGoneTopic(description: unknown): boolean {
  const text = typeof description === "string" ? description.toLowerCase() : "";
  return TOPIC_GONE_MARKERS.some((marker) => text.includes(marker));
}

/** A positive Telegram chat id is a private chat; groups and channels are negative. */
export function isPrivateTelegramChat(chatId: string): boolean {
  return /^[1-9][0-9]*$/u.test(chatId.trim());
}

export function isTopicGoneError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === TELEGRAM_TOPIC_GONE || describesGoneTopic(error.message))
  );
}

/**
 * Per-chat and per-topic sender narrowing. The most specific rule wins (chat and topic, then the
 * chat alone). Rules only narrow: the global allow-lists are checked by the caller as before.
 */
export function senderAllowedHere(
  config: Pick<ChannelAgentConnectionConfig, "senderRules">,
  chatId: string,
  topicId: number | string | undefined,
  userId: string,
): boolean {
  const rules = config.senderRules ?? [];
  const topic = topicId === undefined ? undefined : String(topicId);
  const rule =
    (topic !== undefined
      ? rules.find((entry) => entry.channelId === chatId && entry.topicId === topic)
      : undefined) ??
    rules.find((entry) => entry.channelId === chatId && entry.topicId === undefined);
  return rule === undefined || rule.userIds.includes(userId);
}
