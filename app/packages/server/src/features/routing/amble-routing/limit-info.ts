import {
  classifyProviderAccountFailure,
  classifyProviderFailure,
} from "../../../server/agent/providers/account-switching/index.js";
import type { ProviderLimitSignal } from "../../../server/agent/agent-sdk-types.js";
import { parseClockReset } from "./reset-time.js";

export type RoutingFailureReason = "usage" | "rate" | "authentication" | "error";

export interface LimitInfo {
  reason: RoutingFailureReason;
  /**
   * True when the failure blames one model (model not found or unsupported), not the key. Only
   * that model should be benched; the connection's other models still work. A quota or rate
   * limit is never model-scoped here: it belongs to the account.
   */
  modelScoped?: true;
  /** Epoch milliseconds the limit clears. Absent when the provider did not say. */
  resetsAt?: number;
  remaining?: number;
  limit?: number;
}

export interface ParseLimitInfoInput {
  message: string;
  headers?: Readonly<Record<string, string | number | undefined>>;
  now: number;
  /** Zone used for clock times that do not name one. Defaults to the host zone. */
  timeZone?: string;
  /** A structured provider signal, preferred over the failure text. */
  signal?: ProviderLimitSignal | null;
}

const ABSURD_RESET_MS = 366 * 86_400_000;

const UNIT_MS: Record<string, number> = {
  d: 86_400_000,
  h: 3_600_000,
  m: 60_000,
  s: 1_000,
  ms: 1,
};

/** "1h2m3.5s", "6m0s", "30s", "250ms". Null when the text is not a pure duration. */
function parseDuration(text: string): number | null {
  const trimmed = text.trim().toLowerCase();
  if (!/^(?:\d+(?:\.\d+)?(?:ms|d|h|m|s)\s*)+$/.test(trimmed)) return null;
  let total = 0;
  for (const match of trimmed.matchAll(/(\d+(?:\.\d+)?)(ms|d|h|m|s)/g))
    total += Number(match[1]) * UNIT_MS[match[2]];
  return total;
}

/** Duration, epoch seconds, ISO time or HTTP date, as an absolute epoch-millisecond time. */
function parseResetValue(raw: string | number, now: number): number | undefined {
  const text = String(raw).trim();
  if (!text) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const value = Number(text);
    // Small values are seconds from now (Retry-After); 1e9..1e12 are epoch seconds and anything
    // larger is already epoch milliseconds.
    if (value > 1_000_000_000_000) return value;
    if (value > 1_000_000_000) return value * 1000;
    return value > 0 ? now + value * 1000 : undefined;
  }
  const duration = parseDuration(text);
  if (duration !== null) return duration > 0 ? now + duration : undefined;
  const date = Date.parse(text);
  return Number.isNaN(date) ? undefined : date;
}

function lowerHeaders(headers: ParseLimitInfoInput["headers"]): Map<string, string> {
  const map = new Map<string, string>();
  for (const [name, value] of Object.entries(headers ?? {}))
    if (value !== undefined) map.set(name.toLowerCase(), String(value));
  return map;
}

function parseHeaders(headers: Map<string, string>, now: number): Partial<LimitInfo> {
  const result: Partial<LimitInfo> = {};
  const retryAfter = headers.get("retry-after");
  const retryAt = retryAfter === undefined ? undefined : parseResetValue(retryAfter, now);
  const resets: number[] = [];
  const remaining: number[] = [];
  let limit: number | undefined;
  for (const [name, value] of headers) {
    if (/ratelimit.*reset/.test(name)) {
      const at = parseResetValue(value, now);
      if (at !== undefined) resets.push(at);
    } else if (/ratelimit.*remaining/.test(name) && /^\d+(?:\.\d+)?$/.test(value.trim())) {
      remaining.push(Number(value));
    } else if (/ratelimit.*limit/.test(name) && /^\d+(?:\.\d+)?$/.test(value.trim())) {
      limit ??= Number(value);
    }
  }
  const resetsAt = retryAt ?? (resets.length ? Math.max(...resets) : undefined);
  if (resetsAt !== undefined && resetsAt > now) result.resetsAt = resetsAt;
  if (remaining.length) result.remaining = Math.min(...remaining);
  if (limit !== undefined) result.limit = limit;
  return result;
}

function parseBodyFields(message: string, now: number): number | undefined {
  const inSeconds =
    /"?(?:resets_in_seconds|retry_after_seconds|retry_after|retryAfter)"?\s*[:=]\s*"?(\d+(?:\.\d+)?)/i.exec(
      message,
    );
  if (inSeconds && Number(inSeconds[1]) > 0) return now + Number(inSeconds[1]) * 1000;
  // Google APIs report the wait as {"retryDelay": "58s"}.
  const delay = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message);
  if (delay && Number(delay[1]) > 0) return now + Number(delay[1]) * 1000;
  const at = /"?(?:resets_at|reset_at|resetsAt|reset_time)"?\s*[:=]\s*"?([0-9TZ:.+-]{8,40})/i.exec(
    message,
  );
  if (at) return parseResetValue(at[1], now);
  return undefined;
}

function parseRelative(message: string, now: number): number | undefined {
  const match =
    /(?:try again|retry|resets?|available again|wait)[^.\n]{0,12}?\b(?:in|after)\s+((?:\d+(?:\.\d+)?\s*(?:days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?:\s|,|and\b)*)+)/i.exec(
      message,
    );
  if (!match) return undefined;
  let total = 0;
  // A unit may run straight into the next number ("118h58m") but never into another letter.
  for (const part of match[1].matchAll(
    /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/gi,
  )) {
    const unit = part[2].toLowerCase()[0];
    total += Number(part[1]) * (unit === "d" ? UNIT_MS.d : UNIT_MS[unit]);
  }
  return total > 0 ? now + total : undefined;
}

function parseResetPhrase(message: string, now: number, timeZone: string): number | undefined {
  const iso = /resets?\s*(?:at\s*)?(\d{4}-\d{2}-\d{2}T[0-9:.]+(?:Z|[+-]\d{2}:?\d{2})?)/i.exec(
    message,
  );
  if (iso) {
    const at = Date.parse(iso[1]);
    if (!Number.isNaN(at)) return at;
  }
  return parseClockReset(message, now, timeZone);
}

/**
 * Extract what a provider said about its limit from a real response: headers first, then the
 * error text. Never invents a reset time; a past or unreadable value is dropped.
 */
export function parseLimitInfo(input: ParseLimitInfoInput): LimitInfo {
  const reason = classifyProviderAccountFailure(input.message, input.signal) ?? "error";
  const info: LimitInfo = { reason };
  if (!input.signal && classifyProviderFailure(input.message)?.kind === "model")
    info.modelScoped = true;
  const fromHeaders = parseHeaders(lowerHeaders(input.headers), input.now);
  const timeZone = input.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const resetsAt =
    input.signal?.resetsAt ??
    fromHeaders.resetsAt ??
    parseBodyFields(input.message, input.now) ??
    parseRelative(input.message, input.now) ??
    parseResetPhrase(input.message, input.now, timeZone);
  // A reset more than a year away is a misread, not a limit; treat the time as unknown.
  if (resetsAt !== undefined && resetsAt > input.now && resetsAt - input.now < ABSURD_RESET_MS)
    info.resetsAt = resetsAt;
  if (fromHeaders.remaining !== undefined) info.remaining = fromHeaders.remaining;
  if (fromHeaders.limit !== undefined) info.limit = fromHeaders.limit;
  return info;
}
