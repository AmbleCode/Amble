import { normalizeSlackTs, type SlackMessageLink } from "./links.js";
import { ContextReadError, readContextJson } from "../context-reader/index.js";

const SLACK_API_ORIGIN = "https://slack.com/api";
const DEFAULT_MAX_MESSAGES = 50;
const DEFAULT_MAX_CHARS = 40_000;
const MAX_MESSAGE_CHARS = 4_000;

export type SlackContextErrorCode =
  | "unauthorized"
  | "not_in_channel"
  | "not_found"
  | "rate_limited"
  | "unreachable"
  | "invalid_response";

export class SlackContextError extends Error {
  constructor(
    public readonly code: SlackContextErrorCode,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "SlackContextError";
  }
}

export interface SlackContextMessage {
  ts: string;
  authorId: string | null;
  isBot: boolean;
  text: string;
}

export interface SlackThreadContext {
  channelId: string;
  threadTs: string;
  messages: SlackContextMessage[];
  truncated: boolean;
}

export interface FetchSlackThreadContextOptions {
  token: string;
  link: SlackMessageLink;
  fetchImpl?: typeof fetch;
  maxMessages?: number;
  maxChars?: number;
  signal?: AbortSignal;
}

/**
 * Read the thread a Slack permalink points at, using a bot or user token.
 *
 * A link without `thread_ts` first resolves the message so replies are read from
 * their thread root. The token's owner must be able to see the conversation: a
 * bot token needs the app in the channel, and a user token needs the user in it.
 */
export async function fetchSlackThreadContext(
  options: FetchSlackThreadContextOptions,
): Promise<SlackThreadContext> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxMessages = options.maxMessages ?? DEFAULT_MAX_MESSAGES;
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;

  let rootTs = options.link.threadTs;
  if (!rootTs) {
    const single = await callSlackApi(
      fetchImpl,
      options.token,
      "conversations.history",
      {
        channel: options.link.channelId,
        latest: options.link.messageTs,
        inclusive: "true",
        limit: "1",
      },
      options.signal,
    );
    const message = firstRecord(single.messages);
    // history returns the preceding message when the linked one was deleted.
    if (readString(message?.ts) !== options.link.messageTs)
      throw new SlackContextError("not_found", "Slack could not find that message.");
    rootTs = normalizeSlackTs(readString(message?.thread_ts)) ?? options.link.messageTs;
  }

  const payload = await callSlackApi(
    fetchImpl,
    options.token,
    "conversations.replies",
    {
      channel: options.link.channelId,
      ts: rootTs,
      limit: String(maxMessages),
    },
    options.signal,
  );

  if (!Array.isArray(payload.messages))
    throw new SlackContextError("invalid_response", "Slack returned an unexpected message list.");
  const rawMessages = payload.messages;
  const messages: SlackContextMessage[] = [];
  let truncated = hasMoreMessages(payload, rawMessages.length, maxMessages);
  let usedChars = 0;

  for (const entry of rawMessages.slice(0, maxMessages)) {
    if (!isRecord(entry)) {
      continue;
    }
    const text = boundText(readString(entry.text) ?? "", MAX_MESSAGE_CHARS);
    truncated ||= (readString(entry.text) ?? "").trim().length > MAX_MESSAGE_CHARS;
    if (usedChars + text.length > maxChars) {
      truncated = true;
      break;
    }
    usedChars += text.length;
    messages.push({
      ts: readString(entry.ts) ?? "",
      authorId: readString(entry.user) ?? readString(entry.bot_id),
      isBot: typeof entry.bot_id === "string",
      text,
    });
  }

  if (messages.length === 0) {
    throw new SlackContextError("not_found", "Slack returned no messages for this link.");
  }

  return { channelId: options.link.channelId, threadTs: rootTs, messages, truncated };
}

export function formatSlackThreadContext(context: SlackThreadContext): string {
  const lines: string[] = [
    `Slack thread in channel ${context.channelId} (${context.messages.length} ${
      context.messages.length === 1 ? "message" : "messages"
    })`,
    "",
  ];

  for (const message of context.messages) {
    let author = "unknown";
    if (message.authorId) {
      author = `@${message.authorId}`;
    } else if (message.isBot) {
      author = "bot";
    }
    const when = slackTsToIso(message.ts);
    lines.push(`**${author}**${when ? ` (${when})` : ""}:`);
    lines.push(cleanSlackText(message.text));
    lines.push("");
  }

  if (context.truncated) {
    lines.push("_The thread was truncated to fit the context limit._");
  }

  return lines.join("\n").trimEnd();
}

async function callSlackApi(
  fetchImpl: typeof fetch,
  token: string,
  method: string,
  params: Record<string, string>,
  signal: AbortSignal | undefined,
): Promise<Record<string, unknown>> {
  const url = new URL(`${SLACK_API_ORIGIN}/${method}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  let payload: unknown;
  try {
    payload = await readContextJson({
      provider: "Slack",
      url: url.toString(),
      authorization: `Bearer ${token}`,
      fetchImpl,
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (error instanceof ContextReadError) {
      if (error.status === 401)
        throw new SlackContextError("unauthorized", "Slack rejected the saved token.", 401);
      if (error.status === 429)
        throw new SlackContextError("rate_limited", "Slack rate-limited this request.", 429);
      if (error.status && (error.status < 200 || error.status >= 300))
        throw new SlackContextError(
          "unreachable",
          `Slack returned HTTP ${error.status}.`,
          error.status,
        );
      if (error.code === "invalid_response")
        throw new SlackContextError(
          "invalid_response",
          "Slack returned a response that could not be parsed.",
        );
    }
    throw new SlackContextError("unreachable", "Slack could not be reached.");
  }
  if (!isRecord(payload)) {
    throw new SlackContextError(
      "invalid_response",
      "Slack returned a response that could not be parsed.",
    );
  }
  if (payload.ok !== true) {
    throw mapSlackError(typeof payload.error === "string" ? payload.error : "unknown_error");
  }
  return payload;
}

function mapSlackError(error: string): SlackContextError {
  switch (error) {
    case "invalid_auth":
    case "not_authed":
    case "token_revoked":
    case "token_expired":
    case "account_inactive":
    case "missing_scope":
    case "not_allowed_token_type":
      return new SlackContextError(
        "unauthorized",
        "Slack rejected the saved token. Check the Slack connection token.",
      );
    case "not_in_channel":
      return new SlackContextError(
        "not_in_channel",
        "The Slack app is not in that channel. Invite it with /invite, then try again.",
      );
    case "channel_not_found":
    case "thread_not_found":
    case "message_not_found":
      return new SlackContextError("not_found", "Slack could not find that message or channel.");
    case "ratelimited":
      return new SlackContextError(
        "rate_limited",
        "Slack rate-limited this request. Try again in a minute.",
      );
    default:
      return new SlackContextError("invalid_response", "Slack returned an unexpected error.");
  }
}

function slackTsToIso(ts: string): string | null {
  const seconds = Number.parseFloat(ts);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function cleanSlackText(text: string): string {
  return text
    .replace(/<@([UW][A-Z0-9]+)>/gu, "@$1")
    .replace(/<!([a-z]+)>/gu, "@$1")
    .replace(/&amp;/gu, "&")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'");
}

function boundText(text: string, maxChars: number): string {
  const trimmed = text.trim();
  return trimmed.length > maxChars ? `${trimmed.slice(0, maxChars)}…` : trimmed;
}

function firstRecord(value: unknown): Record<string, unknown> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const first = value[0];
  return isRecord(first) ? first : null;
}

function hasMoreMessages(payload: Record<string, unknown>, count: number, limit: number): boolean {
  const metadata = isRecord(payload.response_metadata) ? payload.response_metadata : null;
  return payload.has_more === true || !!readString(metadata?.next_cursor)?.trim() || count > limit;
}

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
