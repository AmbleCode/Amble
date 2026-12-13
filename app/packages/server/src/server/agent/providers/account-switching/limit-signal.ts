import { z } from "zod";
import type { ProviderLimitSignal } from "../../agent-sdk-types.js";

const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};
const DURATION = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/i;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asRecordOrJson(value: unknown): Record<string, unknown> | null {
  const record = asRecord(value);
  if (record) return record;
  if (typeof value !== "string") return null;
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return null;
  }
}

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value)))
      return Number(value);
  }
  return undefined;
}

function headerRecord(value: unknown): Record<string, string | number | undefined> | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  const headers: Record<string, string | number | undefined> = {};
  for (const [name, entry] of Object.entries(record))
    if (typeof entry === "string" || typeof entry === "number") headers[name] = entry;
  return headers;
}

/** Epoch milliseconds from seconds, milliseconds, a duration or an ISO instant. */
function toInstant(value: unknown, now: number): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    if (value > 1_000_000_000_000) return value;
    if (value > 1_000_000_000) return value * 1000;
    return now + value * 1000;
  }
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(text)) return toInstant(Number(text), now);
  const duration = DURATION.exec(text);
  if (duration) return now + Number(duration[1]) * UNIT_MS[duration[2].toLowerCase()];
  const at = Date.parse(text);
  return Number.isFinite(at) ? at : undefined;
}

function resetFrom(record: Record<string, unknown>, now: number): number | undefined {
  return (
    toInstant(record.resetsAt, now) ??
    toInstant(record.resetAt, now) ??
    toInstant(record.resets_in_seconds, now) ??
    toInstant(record.retryAfter, now) ??
    toInstant(record.retryDelay, now)
  );
}

function isSignal(value: unknown): value is ProviderLimitSignal {
  const record = asRecord(value);
  return (
    record !== null &&
    (record.kind === "usage" || record.kind === "rate" || record.kind === "billing") &&
    typeof record.source === "string"
  );
}

/**
 * The Claude Code `rate_limit_event`'s `rate_limit_info`, but only when the event says the
 * account was rejected. `status` is `allowed`, `allowed_warning` or `rejected`; a warning is
 * usage the registry already records, not a failure.
 */
export function readClaudeRateLimitSignal(
  info: unknown,
  now = Date.now(),
): ProviderLimitSignal | null {
  const parsed = z
    .object({
      status: z.string().optional(),
      rateLimitType: z.string().optional(),
      resetsAt: z.number().finite().optional(),
    })
    .passthrough()
    .safeParse(info);
  if (!parsed.success || parsed.data.status?.toLowerCase() !== "rejected") return null;
  const resetsAt = toInstant(parsed.data.resetsAt, now);
  const window = parsed.data.rateLimitType?.trim();
  return {
    kind: "usage",
    source: "claude",
    ...(window ? { window } : {}),
    ...(resetsAt !== undefined ? { resetsAt } : {}),
  };
}

/**
 * A Codex `turn/completed` or `error` payload whose error identifies `usage_limit_reached`.
 * The window and reset are read from the same error object when present.
 */
export function readCodexLimitSignal(error: unknown, now = Date.now()): ProviderLimitSignal | null {
  const parsed = z
    .object({
      type: z.string().optional(),
      code: z.union([z.string(), z.number()]).optional(),
      name: z.string().optional(),
      message: z.string().optional(),
      window: z.string().optional(),
      windowType: z.string().optional(),
      limitId: z.string().optional(),
      resetsAt: z.number().finite().optional(),
      resetAt: z.number().finite().optional(),
      resets_in_seconds: z.number().finite().optional(),
      error: z.unknown().optional(),
    })
    .passthrough()
    .safeParse(error);
  if (!parsed.success) return null;
  const data = parsed.data;
  const nested = asRecord(data.error);
  const identities = [
    data.type,
    data.code,
    data.name,
    data.message,
    nested?.type,
    nested?.code,
    nested?.name,
    nested?.message,
  ]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.toLowerCase());
  if (!identities.some((value) => value.includes("usage_limit_reached"))) return null;
  const window = firstText(data.window, data.windowType, data.limitId, nested?.window);
  const resetsAt = resetFrom(data, now) ?? (nested ? resetFrom(nested, now) : undefined);
  return {
    kind: "usage",
    source: "codex",
    ...(window ? { window } : {}),
    ...(resetsAt !== undefined ? { resetsAt } : {}),
  };
}

function detailRecords(...sources: unknown[]): Record<string, unknown>[] {
  for (const source of sources) {
    if (!Array.isArray(source)) continue;
    return source.map(asRecord).filter((entry): entry is Record<string, unknown> => entry !== null);
  }
  return [];
}

function googleKind(
  details: readonly Record<string, unknown>[],
  label: string,
): ProviderLimitSignal["kind"] {
  const quotaDetail = details.some((detail) =>
    /QuotaFailure|quota/i.test(firstText(detail["@type"], detail.reason, detail.message) ?? ""),
  );
  return quotaDetail || /quota/i.test(label) ? "usage" : "rate";
}

function googleResetsAt(
  details: readonly Record<string, unknown>[],
  root: Record<string, unknown> | null,
  now: number,
): number | undefined {
  const retry = details
    .map((detail) => toInstant(detail.retryDelay, now))
    .find((value): value is number => value !== undefined);
  if (retry !== undefined) return retry;
  return root ? resetFrom(root, now) : undefined;
}

/**
 * A Google (or any gRPC-style) `RESOURCE_EXHAUSTED` error with `retryDelay`. A QuotaFailure
 * detail is a usage limit; a plain throttling error stays a rate limit.
 */
export function readGoogleLimitSignal(
  error: unknown,
  now = Date.now(),
): ProviderLimitSignal | null {
  const root = asRecordOrJson(error);
  const diagnostic = typeof error === "string" ? error : null;
  if (!root && !diagnostic) return null;
  const data = asRecord(root?.data);
  const nested: Record<string, unknown> = asRecord(root?.error) ?? data ?? root ?? {};
  const carrier: Record<string, unknown> = data ?? nested;
  const label =
    firstText(
      root?.status,
      root?.code,
      nested.status,
      nested.code,
      carrier.message,
      nested.message,
      root?.message,
      diagnostic,
    ) ?? "";
  const code = firstNumber(root?.code, nested.code, carrier.code);
  if (code !== 8 && !/RESOURCE_EXHAUSTED/i.test(label)) return null;
  const details = detailRecords(carrier.details, nested.details, root?.details);
  const resetsAt = googleResetsAt(details, root, now);
  return {
    kind: googleKind(details, label),
    source: "google",
    ...(resetsAt !== undefined ? { resetsAt } : {}),
  };
}

function openCodeMessageKind(message: string): ProviderLimitSignal["kind"] | null {
  if (/usage_limit_reached|usage.?limit|quota|out of (?:extra )?usage/i.test(message))
    return "usage";
  if (/RESOURCE_EXHAUSTED|rate.?limit|too many requests|\b429\b/i.test(message)) return "rate";
  return null;
}

function openCodeHttpSignal(
  record: Record<string, unknown> | null,
  data: Record<string, unknown>,
  now: number,
): ProviderLimitSignal | null {
  const status = firstNumber(data.statusCode, data.status);
  if (status === undefined) return null;
  const headers =
    headerRecord(data.responseHeaders) ?? headerRecord(record?.responseHeaders) ?? undefined;
  const fromHttp = readHttpLimitSignal({ status, ...(headers ? { headers } : {}) }, now);
  return fromHttp ? { ...fromHttp, source: "opencode" } : null;
}

function openCodeResetsAt(
  data: Record<string, unknown>,
  record: Record<string, unknown> | null,
  now: number,
): number | undefined {
  const dataReset = resetFrom(data, now);
  if (dataReset !== undefined) return dataReset;
  return record ? resetFrom(record, now) : undefined;
}

/**
 * An OpenCode server error or exit diagnostic. Its `data.statusCode` and response headers are
 * read first; otherwise the diagnostic text names the limit, which OpenCode Go and Zen report
 * when their upstream refuses the turn.
 */
export function readOpenCodeLimitSignal(
  error: unknown,
  now = Date.now(),
): ProviderLimitSignal | null {
  const record = asRecordOrJson(error);
  const diagnostic = typeof error === "string" ? error : null;
  if (!record && !diagnostic) return null;
  const data: Record<string, unknown> = record ? (asRecord(record.data) ?? record) : {};
  const http = openCodeHttpSignal(record, data, now);
  if (http) return http;
  const message =
    firstText(data.message, record?.message, data.name, record?.name, data.detail, diagnostic) ??
    "";
  const kind = openCodeMessageKind(message);
  if (!kind) return null;
  const resetsAt = openCodeResetsAt(data, record, now);
  return { kind, source: "opencode", ...(resetsAt !== undefined ? { resetsAt } : {}) };
}

const OPENCODE_USAGE_ERRORS = new Set([
  "provider.go-limit",
  "provider.free-limit",
  "provider.budget-limit",
  "provider.model-budget-limit",
  "provider.quota",
]);

const OPENCODE_LIMIT_WINDOWS: readonly [RegExp, string][] = [
  [/\b5[- ]hour\b/i, "five_hour"],
  [/\bweekly\b/i, "weekly"],
  [/\bmonthly\b/i, "monthly"],
];

function openCodeSessionKind(type: string, status?: number): ProviderLimitSignal["kind"] | null {
  if (status === 402) return "billing";
  if (OPENCODE_USAGE_ERRORS.has(type)) return "usage";
  return type === "provider.rate-limit" || status === 429 ? "rate" : null;
}

/** The Go limit that refused: named in the Console's response body, else in the message. */
function openCodeLimitWindow(error: Record<string, unknown>): string | undefined {
  const body = asRecordOrJson(asRecord(error.response)?.body);
  const name = firstText(asRecord(body?.metadata)?.limitName, error.message) ?? "";
  return OPENCODE_LIMIT_WINDOWS.find(([pattern]) => pattern.test(name))?.[1];
}

/**
 * An OpenCode 2 session error: its `type`, HTTP `status`, `retryAfterMs` and, for a Go refusal,
 * the limit's name. `at` is when the failure happened, which `retryAfterMs` counts from.
 */
export function readOpenCodeSessionLimitSignal(
  error: unknown,
  at = Date.now(),
): ProviderLimitSignal | null {
  const record = asRecord(error);
  const type = firstText(record?.type);
  if (!record || !type) return null;
  const kind = openCodeSessionKind(type, firstNumber(record.status));
  if (!kind) return null;
  const wait = firstNumber(record.retryAfterMs);
  const window = kind === "usage" ? openCodeLimitWindow(record) : undefined;
  return {
    kind,
    source: "opencode",
    ...(window ? { window } : {}),
    ...(wait !== undefined && wait > 0 ? { resetsAt: at + wait } : {}),
  };
}

/** A direct-key HTTP response's status and headers. 402 is billing; 429 is a rate limit. */
export function readHttpLimitSignal(
  input: {
    status?: number;
    headers?: Readonly<Record<string, string | number | undefined>>;
  },
  now = Date.now(),
): ProviderLimitSignal | null {
  let kind: ProviderLimitSignal["kind"] | null = null;
  if (input.status === 402) kind = "billing";
  else if (input.status === 429) kind = "rate";
  const headers = new Map<string, string>();
  for (const [name, value] of Object.entries(input.headers ?? {}))
    if (value !== undefined) headers.set(name.toLowerCase(), String(value));
  const resetsAt =
    toInstant(headers.get("retry-after"), now) ??
    toInstant(
      headers.get("x-ratelimit-reset-requests") ??
        headers.get("ratelimit-reset-requests") ??
        headers.get("x-ratelimit-reset-tokens") ??
        headers.get("ratelimit-reset"),
      now,
    );
  if (!kind && resetsAt === undefined) return null;
  return {
    kind: kind ?? "rate",
    source: "http",
    ...(resetsAt !== undefined ? { resetsAt } : {}),
  };
}

/** A structured limit carried by a thrown error (`error.limit`), including its `cause` chain. */
export function readThrownLimitSignal(error: unknown): ProviderLimitSignal | null {
  let current: unknown = error;
  for (let depth = 0; depth < 3; depth += 1) {
    const record = asRecord(current);
    if (!record) return null;
    if (isSignal(record.limit)) return record.limit;
    current = record.cause;
  }
  return null;
}
