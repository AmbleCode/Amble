import type { ChannelAgentPlatform } from "@getpaseo/protocol/channel-agent";

/**
 * Owner warning for an ignored direct message from someone who is not on the approved list.
 * Portions Copyright (c) 2025 Nous Research (MIT; see legal/third-party-notices.txt).
 *
 * Two audiences: the stranger hears nothing (any reply would tell them the bot exists); the owner
 * hears once per sender per host process, in a home channel of the same connection, so a mistyped
 * id can be fixed. Repeats would let a stranger spam the owner, so they stay silent.
 */
export const UNKNOWN_SENDER_MAX_SEEN = 2_048;

/** Remembers which senders the owner already heard about; the oldest is forgotten first. */
export function createUnknownSenderMemory(maxSeen = UNKNOWN_SENDER_MAX_SEEN) {
  const seen = new Map<string, true>();
  const limit = Math.max(1, Math.floor(maxSeen));
  return {
    /** True the first time this sender is seen on this connection (and records it). */
    firstTime(connectionId: string, userId: string): boolean {
      const key = `${connectionId}\u0000${userId}`;
      if (seen.has(key)) {
        seen.delete(key);
        seen.set(key, true);
        return false;
      }
      seen.set(key, true);
      while (seen.size > limit) seen.delete(seen.keys().next().value!);
      return true;
    },
    forget(connectionId: string) {
      for (const key of seen.keys()) if (key.startsWith(`${connectionId}\u0000`)) seen.delete(key);
    },
  };
}

const PLATFORM_LABEL: Partial<Record<ChannelAgentPlatform, string>> = {
  "microsoft-teams": "Microsoft Teams",
  discord: "Discord",
  telegram: "Telegram",
  matrix: "Matrix",
  mattermost: "Mattermost",
  "google-chat": "Google Chat",
  "whatsapp-cloud": "WhatsApp",
  email: "Email",
  sms: "SMS",
  line: "LINE",
  webex: "Webex",
  zulip: "Zulip",
  rocketchat: "Rocket.Chat",
  feishu: "Feishu / Lark",
  dingtalk: "DingTalk",
  wecom: "WeCom",
  qq: "QQ",
  irc: "IRC",
};

/**
 * The owner's notice. Only the platform's own sender id is shown (no display name: names come from
 * the stranger and could carry mentions or links). Mention and link sigils in the id are spaced out
 * so the id cannot ping anyone in the home channel.
 */
export function unknownSenderNotice(platform: ChannelAgentPlatform, userId: string): string {
  const id = Array.from(userId.slice(0, 256))
    .map((character) => ("@<>[]()`*_~#|".includes(character) ? `${character}​` : character))
    .join("");
  return (
    `Amble ignored a direct message on ${PLATFORM_LABEL[platform] ?? platform} from ${id}, who is not an approved sender. ` +
    "If you know them, add this ID to the connection's approved people in Amble, or turn on pairing for direct messages so they can ask for a code."
  );
}
