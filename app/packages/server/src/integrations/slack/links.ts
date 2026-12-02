const SLACK_HOST_SUFFIX = ".slack.com";
const SLACK_EXACT_HOSTS = new Set(["slack.com", "app.slack.com"]);
const SLACK_TS_PATTERN = /^\d{10}\.\d{6}$/;
const SLACK_COMPACT_TS_PATTERN = /^\d{16}$/;
const SLACK_CHANNEL_ID_PATTERN = /^[A-Z0-9]{8,}$/;

export interface SlackMessageLink {
  channelId: string;
  /** The message the link points at, normalized to `seconds.microseconds`. */
  messageTs: string;
  /** Thread root when the link names one; null when only the message is known. */
  threadTs: string | null;
}

/**
 * Parse a Slack message permalink into a channel and message reference.
 *
 * Accepts the archive permalink (`<workspace>.slack.com/archives/<channel>/p<ts>`,
 * including `?thread_ts=`) and the client URL
 * (`app.slack.com/client/<team>/<channel>[/thread/<channel>-<ts>]`).
 */
export function parseSlackMessageLink(raw: string): SlackMessageLink | null {
  const url = parseHttpUrl(raw);
  if (!url || !isSlackHost(url.hostname)) {
    return null;
  }

  const segments = url.pathname
    .split("/")
    .filter(Boolean)
    .map(decodeSegment)
    .filter((segment): segment is string => segment !== null);

  if (segments[0] === "archives") {
    return parseArchivePath(segments, url);
  }
  if (segments[0] === "client") {
    return parseClientPath(segments);
  }
  return null;
}

function parseArchivePath(segments: string[], url: URL): SlackMessageLink | null {
  const channelId = segments[1] ?? "";
  const messageSegment = segments[2] ?? "";
  if (!isChannelId(channelId) || !messageSegment.startsWith("p")) {
    return null;
  }
  const messageTs = normalizeSlackTs(messageSegment.slice(1));
  if (!messageTs) {
    return null;
  }
  const threadTs = normalizeSlackTs(url.searchParams.get("thread_ts"));
  return { channelId, messageTs, threadTs };
}

function parseClientPath(segments: string[]): SlackMessageLink | null {
  const channelId = segments[2] ?? "";
  if (!isChannelId(channelId)) {
    return null;
  }
  if (segments[3] !== "thread") {
    return null;
  }
  const threadSegment = segments[4] ?? "";
  const separator = threadSegment.lastIndexOf("-");
  if (separator <= 0) {
    return null;
  }
  const threadTs = normalizeSlackTs(threadSegment.slice(separator + 1));
  if (!threadTs) {
    return null;
  }
  const threadChannel = threadSegment.slice(0, separator);
  return {
    channelId: isChannelId(threadChannel) ? threadChannel : channelId,
    messageTs: threadTs,
    threadTs,
  };
}

/** Normalize `p1700000000123456`, `1700000000.123456` and `p1700000000.123456`. */
export function normalizeSlackTs(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return null;
  }
  const candidate = trimmed.startsWith("p") ? trimmed.slice(1) : trimmed;
  if (SLACK_TS_PATTERN.test(candidate)) {
    return candidate;
  }
  if (SLACK_COMPACT_TS_PATTERN.test(candidate)) {
    return `${candidate.slice(0, 10)}.${candidate.slice(10)}`;
  }
  return null;
}

function isChannelId(value: string): boolean {
  return SLACK_CHANNEL_ID_PATTERN.test(value);
}

function isSlackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return SLACK_EXACT_HOSTS.has(host) || host.endsWith(SLACK_HOST_SUFFIX);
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
