// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// Conduit/Models/TurnFailure.swift and Conduit/Views/TurnFailureCard.swift at ac64adba.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: TypeScript; the failure is read from the messageId of Amble's
// "[System Error]" timeline row, and Retry is found in Amble's stream items.
import { hideProductCodes } from "@getpaseo/protocol/visible-text";
import type { StreamItem, UserMessageItem } from "@/types/stream";

const KINDS = [
  "limit",
  "busy",
  "budget",
  "outage",
  "rejected",
  "too_long",
  "no_model",
  "auth",
  "generic",
] as const;

export type FailedReplyKind = (typeof KINDS)[number];

export interface FailedReply {
  kind: FailedReplyKind;
  provider: string;
  /** Epoch milliseconds the limit lifts, when the provider said. */
  resetsAt: number | null;
  /** The raw error, for Details. */
  detail: string;
}

const PATTERN = /^amble-turn-failure:([a-z_]+):([^:]*):(-|\d+):/;

function decodeProvider(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Null for an ordinary reply, and for a failure saved by a host that does not type them. */
export function readFailedReply(messageId: string | undefined, text: string): FailedReply | null {
  const match = messageId ? PATTERN.exec(messageId) : null;
  if (!match) return null;
  const [, kind, provider, reset] = match;
  return {
    kind: (KINDS as readonly string[]).includes(kind) ? (kind as FailedReplyKind) : "generic",
    provider: decodeProvider(provider),
    resetsAt: reset === "-" ? null : Number(reset),
    detail: hideProductCodes(text.replace(/^\[System Error\]\s*/, "")),
  };
}

/** Whether Retry can help: not for a budget, a refusal, a chat too long or a sign-in failure. */
export function offersRetry(kind: FailedReplyKind): boolean {
  return kind !== "budget" && kind !== "rejected" && kind !== "too_long" && kind !== "auth";
}

/** Whether another model is the way on. */
export function offersSwitchModel(kind: FailedReplyKind): boolean {
  return kind !== "budget" && kind !== "too_long" && kind !== "auth";
}

export interface RetryTarget {
  message: UserMessageItem;
  /** Steps ran for this reply, so retrying runs them again. */
  ranTools: boolean;
}

/**
 * The message Retry sends again: only for the newest failed reply, while it answers the last
 * message sent. A message with pictures is left to the composer, which holds the picture files.
 */
export function findRetryTarget(items: readonly StreamItem[], itemId: string): RetryTarget | null {
  const at = items.findIndex((item) => item.id === itemId);
  if (at < 0) return null;
  for (const later of items.slice(at + 1)) {
    if (later.kind === "user_message" || later.kind === "assistant_message") return null;
  }
  let ranTools = false;
  for (let index = at - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.kind === "tool_call") {
      const data = item.payload.source === "agent" ? item.payload.data : null;
      ranTools ||= data?.metadata?.synthetic !== true;
    }
    if (item.kind !== "user_message") continue;
    const hasPictures = Boolean(item.images?.length || item.inlineImages?.length);
    return item.text.trim() && !hasPictures ? { message: item, ranTools } : null;
  }
  return null;
}

/**
 * The reset time on this device's clock: the time alone today; on another day the time first,
 * then the weekday and date after an interpunct, so "Resets at …" never repeats "at".
 */
export function formatResetTime(resetsAt: number, now: number, locale: string): string {
  const at = new Date(resetsAt);
  const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(at);
  if (new Date(now).toDateString() === at.toDateString()) return time;
  const day = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(at);
  return `${time} · ${day}`;
}

/** Time left until the reset, in whole hours and minutes. */
export function timeUntil(resetsAt: number, now: number): { hours: number; minutes: number } {
  const total = Math.max(1, Math.ceil((resetsAt - now) / 60_000));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Details' text, for Copy: technical English for bug reports. */
export function diagnostics(failure: FailedReply): string {
  return [
    "── Amble error details ──",
    `kind: ${failure.kind}`,
    failure.provider ? `provider: ${failure.provider}` : null,
    failure.resetsAt === null ? null : `resets: ${new Date(failure.resetsAt).toISOString()}`,
    failure.detail ? `error: ${failure.detail}` : null,
  ]
    .filter((line) => line !== null)
    .join("\n");
}
