import type { AmbleRoutingEntry } from "@getpaseo/protocol/amble-routing";
import { LYRE_ROUTING_DIAGNOSTIC_CODES } from "@getpaseo/protocol/amble-routing";
import type { RoutingFailureReason } from "./limit-info.js";
import type { RoutingConnection } from "./policy.js";

export interface NoticeEntry {
  /** Zero-based position in the list. */
  index: number;
  entry: AmbleRoutingEntry;
  connection?: Pick<RoutingConnection, "displayName">;
}

export interface NoticeFormat {
  now: number;
  timeZone?: string;
}

const REASON_TEXT: Record<RoutingFailureReason, string> = {
  usage: "usage limit reached",
  rate: "rate limit",
  authentication: "sign-in or key rejected",
  error: "error",
};

/** "Key 2 (GPT)": the person's label, else the model, else the saved connection's name. */
export function entryName({ index, entry, connection }: NoticeEntry): string {
  const detail =
    entry.label?.trim() || entry.modelId || connection?.displayName || entry.providerId;
  return `Key ${index + 1} (${detail})`;
}

/** Clock time in the host zone; adds the weekday or date once the reset is not today. */
export function formatResetTime(resetsAt: number, { now, timeZone }: NoticeFormat): string {
  const zone = timeZone ? { timeZone } : {};
  const time = new Intl.DateTimeFormat("en-US", {
    ...zone,
    hour: "numeric",
    minute: "2-digit",
  }).format(resetsAt);
  const day = (at: number) =>
    new Intl.DateTimeFormat("en-US", {
      ...zone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).format(at);
  if (day(resetsAt) === day(now)) return time;
  const withinWeek = resetsAt - now < 6 * 86_400_000;
  const date = new Intl.DateTimeFormat(
    "en-US",
    withinWeek ? { ...zone, weekday: "short" } : { ...zone, month: "short", day: "numeric" },
  ).format(resetsAt);
  return `${date} ${time}`;
}

/** First line of a provider error with anything key-shaped removed. Never a full response body. */
export function redactedErrorExcerpt(message: string): string {
  const line = message.split(/\r?\n/, 1)[0] ?? "";
  const cleaned = line
    .replace(/\b(?:sk|pk|rk|key|tok|ghp|gho|xox[a-z])[-_][A-Za-z0-9_-]{12,}/gi, "[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, "Bearer [redacted]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[redacted]")
    .trim();
  return cleaned.length > 120 ? `${cleaned.slice(0, 117)}...` : cleaned;
}

function failureClause(input: {
  reason: RoutingFailureReason;
  message: string;
  resetsAt?: number;
  format: NoticeFormat;
}): string {
  const base =
    input.reason === "error"
      ? redactedErrorExcerpt(input.message) || REASON_TEXT.error
      : REASON_TEXT[input.reason];
  return input.resetsAt === undefined
    ? base
    : `${base}, resets ${formatResetTime(input.resetsAt, input.format)}`;
}

/** What a Fork replacement loses; the saved chat keeps the full history. */
export const FORK_LOST_LINE =
  "The native session, its cache, provider subagents and in-flight tool state were replaced; older history is still saved in this chat.";

export function switchedNotice(input: {
  /** Null when the chat's previous entry is no longer in the list. */
  failed: NoticeEntry | null;
  next: NoticeEntry;
  reason: RoutingFailureReason;
  message: string;
  resetsAt?: number;
  format: NoticeFormat;
  /** True when the target is another service, so the native session was replaced by Fork. */
  fork: boolean;
}): string {
  const failedName = input.failed ? entryName(input.failed) : "The previous connection";
  const lost = input.fork ? ` ${FORK_LOST_LINE}` : "";
  return `${LYRE_ROUTING_DIAGNOSTIC_CODES.SWITCHED}: ${failedName} failed: ${failureClause(input)}. Switched to ${entryName(input.next)}.${lost}`;
}

export function returnedToTopNotice(input: { from: NoticeEntry; to: NoticeEntry }): string {
  return `${LYRE_ROUTING_DIAGNOSTIC_CODES.RETURNED}: Returned to ${entryName(input.to)}, which can be used again. Left ${entryName(input.from)}.`;
}

/** A mode picked another entry for a new request; nothing failed. */
export function strategySwitchNotice(input: { from: NoticeEntry; to: NoticeEntry }): string {
  return `${LYRE_ROUTING_DIAGNOSTIC_CODES.MOVED}: Continuing on ${entryName(input.to)}. Left ${entryName(input.from)}.`;
}

export function exhaustedNotice(input: {
  failed: NoticeEntry;
  reason: RoutingFailureReason;
  message: string;
  resetsAt?: number;
  nextResetAt: number | null;
  skippedForConsent: boolean;
  format: NoticeFormat;
}): string {
  const reset =
    input.nextResetAt === null
      ? ""
      : ` The earliest reset is ${formatResetTime(input.nextResetAt, input.format)}.`;
  const consent = input.skippedForConsent
    ? " Some entries were skipped because the owner has not allowed that service to receive this chat."
    : "";
  return `${LYRE_ROUTING_DIAGNOSTIC_CODES.EXHAUSTED}: ${entryName(input.failed)} failed: ${failureClause(input)}. Every other entry in the routing list was tried or is unavailable.${reset}${consent} Your message is saved.`;
}

export function switchFailedNotice(input: {
  from: NoticeEntry;
  to: NoticeEntry;
  /** Another entry is tried right away, so the person has nothing to do yet. */
  continuing?: boolean;
}): string {
  const next = input.continuing ? "Trying the next one." : "Check the routing list, then retry.";
  return `${LYRE_ROUTING_DIAGNOSTIC_CODES.SWITCH_FAILED}: Could not switch from ${entryName(input.from)} to ${entryName(input.to)}. ${next}`;
}
