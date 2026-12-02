/**
 * How long an orderly host stop waits for in-flight chat-agent turns.
 *
 * Portions Copyright (c) 2025 Nous Research (MIT):
 * a timeout where `0` is a deliberate "do not wait" and blank, non-numeric or non-finite
 * input falls back to the default. Kept free of imports so the stop path in the daemon
 * worker and the daemon-instance stopper can both use it.
 */
export const CHAT_DRAIN_TIMEOUT_ENV = "AMBLE_CHAT_DRAIN_TIMEOUT_SECONDS";
export const DEFAULT_CHAT_DRAIN_TIMEOUT_MS = 20_000;
/** After turns are cut short, how long their "interrupted" notices get to be delivered. */
export const CHAT_DRAIN_INTERRUPT_GRACE_MS = 5_000;
/** Overrides the notice grace; `0` skips it. This force-interrupt budget is separate from the wait. */
export const CHAT_DRAIN_GRACE_ENV = "AMBLE_CHAT_DRAIN_GRACE_SECONDS";
export const CHAT_DRAIN_MAX_GRACE_MS = 60_000;
/** An owner who sets a huge value still gets a stop that ends. */
export const CHAT_DRAIN_MAX_TIMEOUT_MS = 600_000;

/** Seconds as text or number to milliseconds. */
export function parseChatDrainTimeoutMs(raw: unknown): number {
  if (raw === undefined || raw === null) return DEFAULT_CHAT_DRAIN_TIMEOUT_MS;
  if (typeof raw === "string" && raw.trim() === "") return DEFAULT_CHAT_DRAIN_TIMEOUT_MS;
  const seconds = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(seconds)) return DEFAULT_CHAT_DRAIN_TIMEOUT_MS;
  return Math.min(CHAT_DRAIN_MAX_TIMEOUT_MS, Math.max(0, Math.round(seconds * 1000)));
}

export function chatDrainTimeoutMs(env: Record<string, string | undefined> = process.env): number {
  return parseChatDrainTimeoutMs(env[CHAT_DRAIN_TIMEOUT_ENV]);
}

/** Notice grace after turns are cut short; blank, junk or non-finite input keeps the 5 s default. */
export function chatDrainGraceMs(env: Record<string, string | undefined> = process.env): number {
  const raw = env[CHAT_DRAIN_GRACE_ENV];
  if (raw === undefined || raw.trim() === "") return CHAT_DRAIN_INTERRUPT_GRACE_MS;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds)) return CHAT_DRAIN_INTERRUPT_GRACE_MS;
  return Math.min(CHAT_DRAIN_MAX_GRACE_MS, Math.max(0, Math.round(seconds * 1000)));
}

/** Everything the drain can add to a stop: the wait plus the notice grace. */
export function chatDrainBudgetMs(env: Record<string, string | undefined> = process.env): number {
  return chatDrainTimeoutMs(env) + chatDrainGraceMs(env);
}
