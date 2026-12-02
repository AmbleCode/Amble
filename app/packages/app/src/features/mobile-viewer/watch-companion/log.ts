import { watchJsonBytes } from "./contract";

/**
 * The watch problem log is metadata only. It exists so a failed note, recording, call or link
 * can be diagnosed without reproducing it, and so support gets timings instead of "it didn't
 * work". A note body, title, path, command or audio is never an allowed field.
 */
export const WATCH_LOG_WATCH_MAX_BYTES = 1_048_576;
export const WATCH_LOG_PHONE_MAX_BYTES = 4_194_304;
export const WATCH_LOG_BATCH_MAX_BYTES = 60_000;
export const WATCH_LOG_MAX_EVENTS = 20_000;

export const WATCH_LOG_KINDS = [
  "link",
  "snapshot",
  "voice",
  "approval",
  "send",
  "queue",
  "call",
  "background",
  "failure",
] as const;
export type WatchLogKind = (typeof WATCH_LOG_KINDS)[number];

export interface WatchLogEvent {
  /** Epoch milliseconds, as the watch recorded it. */
  at: number;
  kind: WatchLogKind;
  /** A stable diagnostic code, never free text. */
  code?: string;
  /** A count such as chunks, agents or attempts. */
  count?: number;
  /** A byte size such as a chunk or snapshot. */
  bytes?: number;
  /** An elapsed time such as a recording or call. */
  durationMs?: number;
}

const ALLOWED = new Set(["at", "kind", "code", "count", "bytes", "durationMs"]);
const KIND = new Set<string>(WATCH_LOG_KINDS);
const CODE = /^[A-Z][A-Z0-9_]{2,47}$/;
const MAX_METRIC = 1_000_000_000;
const MAX_AT = 8_640_000_000_000_000;

function integer(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : null;
}

/** One line, or null when it is not exactly an allowed metadata event. */
export function parseWatchLogLine(line: string): WatchLogEvent | null {
  const text = line.trim();
  if (!text) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  // A stray content-shaped field rejects the whole event instead of being guessed away.
  if (Object.keys(record).some((key) => !ALLOWED.has(key))) return null;
  const at = integer(record.at, 0, MAX_AT);
  if (at === null) return null;
  if (typeof record.kind !== "string" || !KIND.has(record.kind)) return null;
  const event: WatchLogEvent = { at, kind: record.kind as WatchLogKind };
  if (record.code !== undefined) {
    if (typeof record.code !== "string" || !CODE.test(record.code)) return null;
    event.code = record.code;
  }
  for (const field of ["count", "bytes", "durationMs"] as const) {
    if (record[field] === undefined) continue;
    const parsed = integer(record[field], 0, MAX_METRIC);
    if (parsed === null) return null;
    event[field] = parsed;
  }
  return event;
}

/** A JSONL batch, or a JSON array for a caller that prefers one document. */
export function parseWatchLogBatch(text: string): WatchLogEvent[] {
  if (!text.trim()) return [];
  if (text.trimStart().startsWith("[")) {
    try {
      const value: unknown = JSON.parse(text);
      if (!Array.isArray(value)) return [];
      return value
        .map((item) => parseWatchLogLine(JSON.stringify(item)))
        .filter((event): event is WatchLogEvent => event !== null);
    } catch {
      return [];
    }
  }
  return text
    .split(/\r?\n/u)
    .map(parseWatchLogLine)
    .filter((event): event is WatchLogEvent => event !== null);
}

/** Serializes only a valid event; a rejected event writes no line. */
export function serializeWatchLogEvent(event: WatchLogEvent): string | null {
  const text = JSON.stringify(event);
  return parseWatchLogLine(text) ? text : null;
}

/**
 * Keeps the newest whole lines within a byte cap. A partial line is never kept, because a
 * truncated JSON line is not a valid event and could hide the tail that matters.
 */
export function boundWatchLog(text: string, maxBytes = WATCH_LOG_PHONE_MAX_BYTES): string {
  const lines = text.split(/\r?\n/u).filter((line) => line.trim().length > 0);
  const kept: string[] = [];
  let bytes = 0;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]!;
    const size = watchJsonBytes(`${line}\n`);
    if (size > maxBytes) continue;
    if (bytes + size > maxBytes) break;
    kept.unshift(line);
    bytes += size;
    if (kept.length >= WATCH_LOG_MAX_EVENTS) break;
  }
  return kept.join("\n");
}

export interface WatchLogSummary {
  events: number;
  bytes: number;
  firstAt: number | null;
  lastAt: number | null;
  kinds: Partial<Record<WatchLogKind, number>>;
}

export function summarizeWatchLog(text: string): WatchLogSummary {
  const parsed = parseWatchLogBatch(text);
  const kinds: Partial<Record<WatchLogKind, number>> = {};
  let firstAt: number | null = null;
  let lastAt: number | null = null;
  for (const event of parsed) {
    kinds[event.kind] = (kinds[event.kind] ?? 0) + 1;
    firstAt = firstAt === null ? event.at : Math.min(firstAt, event.at);
    lastAt = lastAt === null ? event.at : Math.max(lastAt, event.at);
  }
  return {
    events: parsed.length,
    bytes: watchJsonBytes(text),
    firstAt,
    lastAt,
    kinds,
  };
}

/** A human-readable report for the phone's share sheet. It contains only allowed metadata. */
export function formatWatchLogReport(text: string): string {
  const lines = parseWatchLogBatch(text).map((event) => {
    const detail = [
      `at=${event.at}`,
      `kind=${event.kind}`,
      event.code ? `code=${event.code}` : null,
      event.count !== undefined ? `count=${event.count}` : null,
      event.bytes !== undefined ? `bytes=${event.bytes}` : null,
      event.durationMs !== undefined ? `durationMs=${event.durationMs}` : null,
    ]
      .filter(Boolean)
      .join(" ");
    return detail;
  });
  return lines.join("\n");
}
