const TEAMS_HOSTS = new Set(["teams.microsoft.com", "teams.cloud.microsoft"]);
const TEAMS_MESSAGE_ID_PATTERN = /^\d+$/;
const TEAMS_CHANNEL_ID_PATTERN = /@thread\.tacv2$/u;
const TEAMS_CHAT_ID_PATTERN = /@(?:thread\.v2|unq\.gbl\.spaces)$/u;

export interface TeamsMessageLink {
  /** Channel id or chat id from the link path. */
  threadId: string;
  messageId: string;
  /** Team id for channel links; null for chats and for links that omit it. */
  teamId: string | null;
  /** Root message id when the link points at a reply. */
  parentMessageId: string | null;
}

export type TeamsConversationKind = "channel" | "chat";

/**
 * Parse a Microsoft Teams message deep link
 * (`teams.microsoft.com/l/message/<threadId>/<messageId>?...`).
 *
 * The team id comes from the `groupId` query parameter or the `context` JSON
 * that Teams puts on copied links.
 */
export function parseTeamsMessageLink(raw: string): TeamsMessageLink | null {
  const url = parseHttpUrl(raw);
  if (!url || !TEAMS_HOSTS.has(url.hostname.toLowerCase())) {
    return null;
  }

  const segments = url.pathname
    .split("/")
    .filter(Boolean)
    .map(decodeSegment)
    .filter((segment): segment is string => segment !== null);
  if (segments[0] !== "l" || segments[1] !== "message") {
    return null;
  }

  const threadId = segments[2] ?? "";
  const messageId = segments[3] ?? "";
  if (!threadId || !TEAMS_MESSAGE_ID_PATTERN.test(messageId)) {
    return null;
  }

  const context = parseContextJson(url.searchParams.get("context"));
  const teamId =
    readString(url.searchParams.get("groupId")) ??
    readString(context?.groupId) ??
    readString(context?.teamId);
  const parentMessageId =
    readString(url.searchParams.get("parentMessageId")) ?? readString(context?.parentMessageId);

  return {
    threadId,
    messageId,
    teamId: teamId && teamId.trim() ? teamId : null,
    parentMessageId: parentMessageId && parentMessageId.trim() ? parentMessageId : null,
  };
}

export function classifyTeamsConversation(link: TeamsMessageLink): TeamsConversationKind | null {
  if (TEAMS_CHAT_ID_PATTERN.test(link.threadId)) {
    return "chat";
  }
  if (TEAMS_CHANNEL_ID_PATTERN.test(link.threadId)) {
    return "channel";
  }
  return link.teamId ? "channel" : null;
}

function parseContextJson(value: string | null): Record<string, unknown> | null {
  if (!value) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function parseHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : null;
  } catch {
    return null;
  }
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}
