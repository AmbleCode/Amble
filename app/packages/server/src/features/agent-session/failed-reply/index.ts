// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// Conduit/Models/TurnFailure.swift at ac64adba.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: TypeScript, on the host; Hermes is told a layer and a code, so Amble reads
// the same kinds from the provider's limit signal, error text and code.
//
// The type travels in the messageId of the existing "[System Error]" timeline row, so it is
// persisted with the row and needs no wire change: an older app still shows the text line.
// Decoded by app/src/features/agent-session/failed-reply/model.ts.
import { randomUUID } from "node:crypto";
import type {
  AgentTimelineItem,
  ProviderLimitSignal,
} from "../../../server/agent/agent-sdk-types.js";

export type TurnFailureKind =
  | "limit"
  | "busy"
  | "budget"
  | "outage"
  | "rejected"
  | "too_long"
  | "no_model"
  | "auth"
  | "generic";

export interface TurnFailure {
  kind: TurnFailureKind;
  provider: string;
  /** Epoch milliseconds the limit clears, when the provider said. */
  resetsAt?: number;
}

const MESSAGE_ID_PREFIX = "amble-turn-failure:";

// First match wins, so the specific readings come before the status codes they share.
const TEXT_KINDS: ReadonlyArray<readonly [TurnFailureKind, RegExp]> = [
  [
    "too_long",
    /context.?(?:length|window|overflow)|context_length_exceeded|prompt is too long|input is too long|too many tokens|maximum context|request_too_large|payload_too_large|\b413\b/i,
  ],
  [
    "budget",
    /insufficient.{0,12}(?:credit|balance|funds|quota)|credit balance|billing|payment required|budget.?limit|out of credits|\b402\b/i,
  ],
  [
    "no_model",
    /model.?not.?found|model_not_found|unknown model|no such model|model .{0,80}(?:does not exist|is not (?:available|supported)|not found)/i,
  ],
  [
    "limit",
    /usage.?limit|usage_limit_reached|hit your (?:\w+ )?limit|(?:session|weekly|5-hour|monthly) limit|quota (?:exceeded|exhausted)|exceeded your .{0,30}quota|out of (?:extra )?usage/i,
  ],
  // As in Hermes: a 429 on the person's own key is their limit; an upstream one is everybody's.
  ["busy", /upstream.{0,3}rate.?limit|at capacity/i],
  ["limit", /rate.?limit|too many requests|resource_exhausted|\b429\b/i],
  [
    "auth",
    /unauthori[sz]ed|authentication|invalid.{0,12}(?:api.?key|x-api-key|token|credentials)|not (?:logged|signed) in|please (?:run \/login|log ?in|sign in)|token (?:has )?expired|code: auth(?:_permanent)?\b|oauth|forbidden|\b40[13]\b/i,
  ],
  [
    "outage",
    /overloaded|internal server error|server_error|bad gateway|service unavailable|gateway time.?out|timed? ?out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up|fetch failed|network error|connection (?:error|reset|refused|closed)|stream_drop|stream disconnected|\b5\d\d\b/i,
  ],
  [
    "rejected",
    /invalid_request|bad request|content.?(?:policy|filter)|safety|refused this request|format_error|policy_blocked|invalid_encrypted_content|multimodal_tool_content_unsupported|image_too_large|image_corrupt|\b4(?:00|22)\b/i,
  ],
];

const UNIT_MS: Record<string, number> = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1_000 };

/** A reset time the provider wrote into its error text: an epoch, or "try again in 3h 20m". */
function resetFromText(text: string, now: number): number | undefined {
  const epoch = /limit reached\|(\d{10})\b/i.exec(text);
  if (epoch) return Number(epoch[1]) * 1000;
  const wait =
    /(?:try again|resets?|retry) in ((?:\d+(?:\.\d+)?\s*(?:days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|[dhms])(?![a-z])[\s,]*(?:and\s+)?)+)/i.exec(
      text,
    );
  if (!wait) return undefined;
  let total = 0;
  for (const part of wait[1].matchAll(/(\d+(?:\.\d+)?)\s*([dhms])/gi))
    total += Number(part[1]) * UNIT_MS[part[2].toLowerCase()];
  return total > 0 ? Math.round(now + total) : undefined;
}

export function classifyTurnFailure(
  input: { provider: string; text: string; limit?: ProviderLimitSignal },
  now = Date.now(),
): TurnFailure {
  const { provider, text, limit } = input;
  const resetsAt = limit?.resetsAt ?? resetFromText(text, now);
  const reset = resetsAt !== undefined && resetsAt > now ? { resetsAt } : {};
  if (limit?.kind === "billing") return { kind: "budget", provider };
  if (limit?.kind === "usage") return { kind: "limit", provider, ...reset };
  if (limit?.kind === "rate") return { kind: "limit", provider, ...reset };
  const kind = TEXT_KINDS.find(([, pattern]) => pattern.test(text))?.[0] ?? "generic";
  return kind === "limit" || kind === "busy" ? { kind, provider, ...reset } : { kind, provider };
}

export function encodeTurnFailureMessageId(
  failure: TurnFailure,
  id: string = randomUUID(),
): string {
  const reset = failure.resetsAt === undefined ? "-" : String(Math.round(failure.resetsAt));
  return `${MESSAGE_ID_PREFIX}${failure.kind}:${encodeURIComponent(failure.provider)}:${reset}:${id}`;
}

export function turnFailureMessageId(input: {
  provider: string;
  text: string;
  limit?: ProviderLimitSignal;
}): string {
  return encodeTurnFailureMessageId(classifyTurnFailure(input));
}

interface Row {
  item: AgentTimelineItem;
  turnId?: string;
}

/**
 * The failure row is its own message on screen, but code that reads "the last reply" still
 * gets the partial reply together with its error, as before the row had an id.
 */
export function readsAsOneReplyWithFailure(previous: Row, next: Row): boolean {
  return (
    previous.item.type === "assistant_message" &&
    next.item.type === "assistant_message" &&
    previous.turnId === next.turnId &&
    next.item.messageId?.startsWith(MESSAGE_ID_PREFIX) === true
  );
}
