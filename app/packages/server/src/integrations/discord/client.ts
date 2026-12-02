import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ReadContext,
} from "../context-reader/index.js";
import type { DiscordMessageLink } from "./links.js";

const MessageSchema = z.object({
  id: z.string().regex(/^[0-9]{1,20}$/u),
  channel_id: z.string(),
  content: z.string(),
  timestamp: z.string().datetime({ offset: true }),
  author: z.object({ id: z.string(), username: z.string(), global_name: z.string().nullish() }),
});

/** Discord REST v10, using a bot installed in the linked server. No Gateway or self-bot. */
export async function fetchDiscordContext(options: {
  token: string;
  link: DiscordMessageLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const get = (suffix: string) =>
    readContextJson({
      provider: "Discord",
      url: `https://discord.com/api/v10/channels/${encodeURIComponent(options.link.channelId)}${suffix}`,
      authorization: `Bot ${options.token}`,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
  const channel = z.object({ id: z.string(), guild_id: z.string() }).safeParse(await get(""));
  if (
    !channel.success ||
    channel.data.id !== options.link.channelId ||
    channel.data.guild_id !== options.link.guildId
  ) {
    throw new ContextReadError(
      "not_found",
      "Discord could not match the channel to the linked server.",
    );
  }
  const target = MessageSchema.safeParse(
    await get(`/messages/${encodeURIComponent(options.link.messageId)}`),
  );
  if (
    !target.success ||
    target.data.id !== options.link.messageId ||
    target.data.channel_id !== options.link.channelId
  ) {
    throw new ContextReadError(
      "invalid_response",
      "Discord returned an unexpected linked message.",
    );
  }
  const page = z
    .array(MessageSchema)
    .max(100)
    .safeParse(
      await get(`/messages?around=${encodeURIComponent(options.link.messageId)}&limit=50`),
    );
  if (!page.success || page.data.some((message) => message.channel_id !== options.link.channelId)) {
    throw new ContextReadError("invalid_response", "Discord returned an unexpected message list.");
  }
  const unique = new Map([target.data, ...page.data].map((message) => [message.id, message]));
  // Keep the exact linked read if the message was edited during the window request.
  unique.set(target.data.id, target.data);
  return formatReadContext({
    title: `Discord conversation in channel ${options.link.channelId}`,
    notice: `Excerpt around linked message ${options.link.messageId}; nearby channel messages may be separate discussions. Attachments and embeds are not read.`,
    truncated: page.data.length >= 50,
    entries: [...unique.values()].map((message) => ({
      id: message.id,
      author: message.author.global_name || message.author.username,
      timestamp: message.timestamp,
      text:
        message.content ||
        "[No message text returned. This may be a non-text message, or the bot may need Message Content intent enabled/approved in Discord.]",
    })),
  });
}
