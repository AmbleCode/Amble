import { classifyTeamsConversation, type TeamsMessageLink } from "./links.js";
import { ContextReadError, readContextJson } from "../context-reader/index.js";

const GRAPH_ORIGIN = "https://graph.microsoft.com/v1.0";
const DEFAULT_MAX_MESSAGES = 50;
const DEFAULT_MAX_CHARS = 40_000;
const MAX_MESSAGE_CHARS = 4_000;

export type TeamsContextErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "unreachable"
  | "invalid_response"
  | "unsupported_link";

export class TeamsContextError extends Error {
  constructor(
    public readonly code: TeamsContextErrorCode,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "TeamsContextError";
  }
}

export interface TeamsContextMessage {
  id: string;
  authorName: string;
  createdDateTime: string | null;
  text: string;
}

interface ParsedTeamsMessage extends TeamsContextMessage {
  truncated: boolean;
}

export interface TeamsThreadContext {
  conversationKind: "channel" | "chat";
  threadId: string;
  rootMessageId: string;
  messages: TeamsContextMessage[];
  truncated: boolean;
}

export interface FetchTeamsThreadContextOptions {
  accessToken: string;
  link: TeamsMessageLink;
  fetchImpl?: typeof fetch;
  maxMessages?: number;
  maxChars?: number;
  signal?: AbortSignal;
}

/**
 * Read the conversation a Teams message deep link points at, using a delegated
 * Microsoft Graph token.
 *
 * Channel links need a team id (`groupId`) and `ChannelMessage.Read.All`
 * delegated admin consent; chat links need `Chat.Read`, subject to the tenant's
 * consent policy. Channel replies and chat message excerpts use separate APIs.
 */
export async function fetchTeamsThreadContext(
  options: FetchTeamsThreadContextOptions,
): Promise<TeamsThreadContext> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const kind = classifyTeamsConversation(options.link);
  if (!kind) {
    throw new TeamsContextError(
      "unsupported_link",
      "This Teams link does not identify a channel or chat.",
    );
  }
  if (kind === "channel" && !options.link.teamId) {
    throw new TeamsContextError(
      "unsupported_link",
      "This Teams link does not identify the team. Copy the link again from Teams and retry.",
    );
  }

  const maxMessages = options.maxMessages ?? DEFAULT_MAX_MESSAGES;
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;

  const resolved =
    kind === "chat"
      ? { rootMessageId: options.link.messageId, message: null }
      : await resolveRootMessage(fetchImpl, options, kind);
  const root =
    resolved.message ?? (await fetchMessage(fetchImpl, options, kind, resolved.rootMessageId));
  const replies = await fetchReplies(fetchImpl, options, kind, root, maxMessages);

  const messages: TeamsContextMessage[] = [];
  let truncated = replies.truncated;
  let usedChars = 0;

  // Keep the exact linked/root message even if the excerpt fills the budget.
  for (const entry of [root, ...replies.messages]) {
    if (messages.length >= maxMessages || usedChars + entry.text.length > maxChars) {
      truncated = true;
      break;
    }
    usedChars += entry.text.length;
    truncated ||= entry.truncated;
    messages.push({
      id: entry.id,
      authorName: entry.authorName,
      createdDateTime: entry.createdDateTime,
      text: entry.text,
    });
  }

  messages.sort(
    (a, b) => Date.parse(a.createdDateTime ?? "") - Date.parse(b.createdDateTime ?? ""),
  );

  if (messages.length === 0) {
    throw new TeamsContextError("not_found", "Microsoft Graph returned no messages for this link.");
  }

  return {
    conversationKind: kind,
    threadId: options.link.threadId,
    rootMessageId: resolved.rootMessageId,
    messages,
    truncated,
  };
}

export function formatTeamsThreadContext(context: TeamsThreadContext): string {
  const label =
    context.conversationKind === "channel"
      ? "Microsoft Teams channel thread"
      : "Microsoft Teams chat excerpt";
  const lines: string[] = [
    `${label} (${context.messages.length} ${
      context.messages.length === 1 ? "message" : "messages"
    })`,
    "",
  ];

  if (context.conversationKind === "chat") {
    lines.push(
      "Linked message and preceding chat messages; this is an excerpt, not a complete thread.",
      "",
    );
  }

  for (const message of context.messages) {
    lines.push(
      `**${message.authorName}**${message.createdDateTime ? ` (${message.createdDateTime})` : ""}:`,
    );
    lines.push(message.text);
    lines.push("");
  }

  if (context.truncated) {
    lines.push("_The thread was truncated to fit the context limit._");
  }

  return lines.join("\n").trimEnd();
}

export function teamsHtmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/giu, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/giu, "\n")
    .replace(/<[^>]*>/gu, "")
    .replace(/&nbsp;/gu, " ")
    .replace(/&amp;/gu, "&")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

async function resolveRootMessage(
  fetchImpl: typeof fetch,
  options: FetchTeamsThreadContextOptions,
  kind: "channel" | "chat",
): Promise<{ rootMessageId: string; message: ParsedTeamsMessage | null }> {
  if (options.link.parentMessageId) {
    return { rootMessageId: options.link.parentMessageId, message: null };
  }
  const payload = await graphGetJson(fetchImpl, options, kind, options.link.messageId);
  const message = toContextMessage(payload);
  if (message.id !== options.link.messageId) throw unexpectedMessage();
  const rootMessageId = readString(payload.replyToId) ?? message.id;
  return {
    rootMessageId,
    message: message.id === rootMessageId ? message : null,
  };
}

async function fetchMessage(
  fetchImpl: typeof fetch,
  options: FetchTeamsThreadContextOptions,
  kind: "channel" | "chat",
  messageId: string,
): Promise<ParsedTeamsMessage> {
  const payload = await graphGetJson(fetchImpl, options, kind, messageId);
  const message = toContextMessage(payload);
  if (message.id !== messageId) throw unexpectedMessage();
  return message;
}

async function fetchReplies(
  fetchImpl: typeof fetch,
  options: FetchTeamsThreadContextOptions,
  kind: "channel" | "chat",
  root: ParsedTeamsMessage,
  maxMessages: number,
): Promise<{ messages: ParsedTeamsMessage[]; truncated: boolean }> {
  if (maxMessages <= 1) return { messages: [], truncated: true };
  const query = new URLSearchParams({ $top: String(Math.min(50, maxMessages)) });
  if (kind === "chat") {
    if (!root.createdDateTime || !Number.isFinite(Date.parse(root.createdDateTime)))
      throw unexpectedMessage();
    query.set("$orderby", "createdDateTime desc");
    query.set("$filter", `createdDateTime lt ${root.createdDateTime}`);
  }
  const payload = await graphGetJson(
    fetchImpl,
    options,
    kind,
    kind === "channel" ? root.id : null,
    `?${query}`,
    kind === "channel",
  );
  const value = payload.value;
  if (!Array.isArray(value)) {
    throw new TeamsContextError(
      "invalid_response",
      "Microsoft Graph returned an unexpected message list.",
    );
  }
  const messages = value.map((entry) => {
    if (!isRecord(entry)) throw unexpectedMessage();
    return toContextMessage(entry);
  });
  return {
    messages: messages.filter((message) => message.id !== root.id),
    truncated: typeof payload["@odata.nextLink"] === "string" || messages.length >= maxMessages,
  };
}

async function graphGetJson(
  fetchImpl: typeof fetch,
  options: FetchTeamsThreadContextOptions,
  kind: "channel" | "chat",
  messageId: string | null,
  query = "",
  replies = false,
): Promise<Record<string, unknown>> {
  const link = options.link;
  const base =
    kind === "channel"
      ? `${GRAPH_ORIGIN}/teams/${encodeURIComponent(link.teamId ?? "")}/channels/${encodeURIComponent(link.threadId)}/messages`
      : `${GRAPH_ORIGIN}/chats/${encodeURIComponent(link.threadId)}/messages`;
  const url = `${base}${messageId === null ? "" : `/${encodeURIComponent(messageId)}`}${replies ? "/replies" : ""}${query}`;

  let payload: unknown;
  try {
    payload = await readContextJson({
      provider: "Microsoft Graph",
      url,
      authorization: `Bearer ${options.accessToken}`,
      fetchImpl,
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason;
    if (error instanceof ContextReadError) {
      if (error.status === 401)
        throw new TeamsContextError(
          "unauthorized",
          "Microsoft Graph rejected the saved token.",
          401,
        );
      if (error.status === 403)
        throw new TeamsContextError(
          "forbidden",
          "Microsoft Graph denied access. An administrator may need to consent to the Teams message permissions.",
          403,
        );
      if (error.status === 404)
        throw new TeamsContextError(
          "not_found",
          "Microsoft Graph could not find that message.",
          404,
        );
      if (error.status === 429)
        throw new TeamsContextError(
          "rate_limited",
          "Microsoft Graph rate-limited this request.",
          429,
        );
      if (error.status && (error.status < 200 || error.status >= 300))
        throw new TeamsContextError(
          "unreachable",
          `Microsoft Graph returned HTTP ${error.status}.`,
          error.status,
        );
      if (error.code === "invalid_response")
        throw new TeamsContextError(
          "invalid_response",
          "Microsoft Graph returned a response that could not be parsed.",
        );
    }
    throw new TeamsContextError("unreachable", "Microsoft Graph could not be reached.");
  }
  if (!isRecord(payload)) {
    throw new TeamsContextError(
      "invalid_response",
      "Microsoft Graph returned a response that could not be parsed.",
    );
  }
  return payload;
}

function unexpectedMessage(): TeamsContextError {
  return new TeamsContextError(
    "invalid_response",
    "Microsoft Graph returned an unexpected message.",
  );
}

function toContextMessage(entry: Record<string, unknown>): ParsedTeamsMessage {
  const id = readString(entry.id);
  if (!id) {
    throw unexpectedMessage();
  }
  const body = isRecord(entry.body) ? entry.body : null;
  const content = readString(body?.content);
  if (content === null) throw unexpectedMessage();
  const text = body?.contentType === "html" ? teamsHtmlToText(content) : content.trim();
  const from = isRecord(entry.from) ? entry.from : null;
  const user = from && isRecord(from.user) ? from.user : null;
  const application = from && isRecord(from.application) ? from.application : null;
  return {
    id,
    authorName: readString(user?.displayName) ?? readString(application?.displayName) ?? "Unknown",
    createdDateTime: readString(entry.createdDateTime),
    text: boundText(text, MAX_MESSAGE_CHARS),
    truncated: text.length > MAX_MESSAGE_CHARS,
  };
}

function boundText(text: string, maxChars: number): string {
  const trimmed = text.trim();
  return trimmed.length > maxChars ? `${trimmed.slice(0, maxChars)}…` : trimmed;
}

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
