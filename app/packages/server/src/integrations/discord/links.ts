export interface DiscordMessageLink {
  guildId: string;
  channelId: string;
  messageId: string;
}

export function parseDiscordMessageLink(value: string): DiscordMessageLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !["discord.com", "canary.discord.com", "ptb.discord.com", "discordapp.com"].includes(
        url.hostname,
      )
    )
      return null;
    // Bots cannot read another user's personal DMs; accept server links only.
    const match = /^\/channels\/([0-9]{1,20})\/([0-9]{1,20})\/([0-9]{1,20})\/?$/u.exec(
      url.pathname,
    );
    return match ? { guildId: match[1]!, channelId: match[2]!, messageId: match[3]! } : null;
  } catch {
    return null;
  }
}
