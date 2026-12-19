// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// src/renderer/src/state/promptCache.ts and src/renderer/src/state/usePromptCache.ts at 400e2399.
// Modified by Amble: the host sends the deadline as AgentUsage.promptCacheWarmUntil, and the
// switch is an app setting rather than localStorage.
/** What a frame says about the deadline: a new one, unknown now, or nothing. */
export type PromptCacheReading =
  | { kind: "until"; at: number }
  | { kind: "unknown" }
  | { kind: "unchanged" };

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Reads a usage payload that carries a prompt cache deadline. Hermes sends the deadline
 * only while the window is known, so a complete usage view without it means the window
 * is unknown now; a partial frame changes nothing.
 */
export function promptCacheReading(payload: unknown): PromptCacheReading {
  if (!payload || typeof payload !== "object") return { kind: "unchanged" };
  const frame = payload as Record<string, unknown>;
  if (finite(frame.promptCacheWarmUntil)) {
    return { kind: "until", at: Math.max(0, frame.promptCacheWarmUntil) };
  }
  if (finite(frame.prompt_cache_warm_until)) {
    return { kind: "until", at: Math.max(0, frame.prompt_cache_warm_until) };
  }
  const usage = frame.usage;
  if (!usage || typeof usage !== "object") return { kind: "unchanged" };
  const view = usage as Record<string, unknown>;
  if (finite(view.promptCacheWarmUntil)) {
    return { kind: "until", at: Math.max(0, view.promptCacheWarmUntil) };
  }
  if (finite(view.cache_warm_until)) {
    return { kind: "until", at: Math.max(0, view.cache_warm_until) };
  }
  return view.calls !== undefined ? { kind: "unknown" } : { kind: "unchanged" };
}

/** The chat's deadline after a reading: undefined while unknown. */
export function applyPromptCache(
  previous: number | undefined,
  reading: PromptCacheReading,
): number | undefined {
  if (reading.kind === "until") return reading.at;
  if (reading.kind === "unknown") return undefined;
  return previous;
}

/** True while the cache is live at `nowMs`, false at or after its deadline (0 included), undefined while unknown. */
export function promptCacheLive(warmUntil: number | undefined, nowMs: number): boolean | undefined {
  return finite(warmUntil) ? nowMs < warmUntil * 1000 : undefined;
}

const units = new Map<string, Intl.NumberFormat>();
function unit(value: number, name: "minute" | "hour", locale: string): string {
  const key = `${locale}\t${name}`;
  let format = units.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "narrow" });
    units.set(key, format);
  }
  return format.format(value);
}

/**
 * How long a live cache has left, in whole minutes (`4m`, `1h 5m`), `<1m` in the
 * last one, so the chip changes once a minute. Hermes' `promptCacheTimeLeft` rule,
 * in the person's language.
 */
export function promptCacheTimeLeft(warmUntil: number, nowMs: number, locale = "en"): string {
  const remaining = Math.floor(warmUntil - nowMs / 1000);
  if (remaining < 60) return `<${unit(1, "minute", locale)}`;
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor(remaining / 60) % 60;
  if (!hours) return unit(minutes, "minute", locale);
  return minutes
    ? `${unit(hours, "hour", locale)} ${unit(minutes, "minute", locale)}`
    : unit(hours, "hour", locale);
}

/** When the time left next changes (ms epoch): as each whole minute runs out, the last one at the deadline. */
export function promptCacheNextChangeMs(warmUntil: number, nowMs: number): number {
  return (warmUntil - 60 * Math.floor(Math.max(0, warmUntil - nowMs / 1000) / 60)) * 1000;
}

/** The clock time it goes cold, as the person's computer shows times. */
export function promptCacheClock(warmUntil: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(
    new Date(warmUntil * 1000),
  );
}
