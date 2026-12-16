/**
 * Standing intents: event-conditioned reminders ("when X comes up, remind me of Y").
 *
 * Adapted from OpenClaw's standing-intents-model.ts (tag v2026.12.11), changed by Amble
 * Contributors: no SQLite, scope identities are Amble's connection/channel/sender ids, and the
 * owner key replaces the per-agent database. See app/MODIFICATIONS.md.
 *
 * MIT License
 *
 * Copyright (c) 2026 OpenClaw Foundation
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { z } from "zod";

export const DEFAULT_INTENT_COOLDOWN_SECONDS = 24 * 60 * 60;
export const DEFAULT_INTENT_MAX_FIRES = 3;
export const DEFAULT_INTENT_EXPIRY_MS = 90 * 24 * 60 * 60_000;
export const INTENT_INJECTION_MAX_COUNT = 3;
export const INTENT_INJECTION_MAX_CHARS = 1_200;
export const INTENT_DESCRIPTION_MAX_CHARS = 500;
export const INTENT_KEYWORD_MAX_COUNT = 24;
export const INTENT_KEYWORD_MAX_CHARS = 120;
/** At most this many rows are examined per turn so a noisy trigger set cannot stall a reply. */
export const INTENT_MATCH_CANDIDATE_LIMIT = 256;
/** Live (not yet done, cancelled or expired) intents one owner key may hold. */
export const INTENT_ACTIVE_LIMIT = 128;
/** Finished rows are kept this long so the list can still show what happened. */
export const INTENT_TERMINAL_RETENTION_MS = 30 * 24 * 60 * 60_000;

export const StandingIntentStatusSchema = z.enum([
  "pending",
  "armed",
  "fired",
  "done",
  "cancelled",
  "expired",
]);
export type StandingIntentStatus = z.infer<typeof StandingIntentStatusSchema>;
export const LIVE_STATUSES: readonly StandingIntentStatus[] = ["pending", "armed", "fired"];

export type IntentScope = "conversation" | "channel" | "anywhere";
export type IntentSenderScope = "sender" | "anyone";

/**
 * The stored row. `ownerKey` names the Bot (or, for a chat connection with no Bot, the
 * connection) the intent belongs to; it is never taken from the model. `channelScope` and
 * `senderScope` are the encoded identities from {@link encodeChannelScope} and
 * {@link encodeSenderScope}; null means "any".
 */
export const StandingIntentRowSchema = z.strictObject({
  id: z.string().min(1).max(100),
  ownerKey: z.string().min(1).max(300),
  description: z.string().min(1).max(INTENT_DESCRIPTION_MAX_CHARS),
  triggerKeywords: z
    .array(z.string().min(1).max(INTENT_KEYWORD_MAX_CHARS))
    .max(INTENT_KEYWORD_MAX_COUNT),
  channelScope: z.string().max(1000).nullable(),
  senderScope: z.string().max(1000).nullable(),
  /** The encoded identity of the person who created it. Never null: an unknown creator cannot fire. */
  creatorSender: z.string().min(1).max(1000),
  status: StandingIntentStatusSchema,
  expiresAt: z.number().int().safe(),
  maxFires: z.number().int().safe().positive(),
  fireCount: z.number().int().safe().nonnegative(),
  cooldownSeconds: z.number().int().safe().nonnegative(),
  lastFiredAt: z.number().int().safe().nullable(),
  createdAt: z.number().int().safe(),
  /** When it reached done, cancelled or expired; finished rows are dropped after a retention period. */
  closedAt: z.number().int().safe().nullable(),
  /** The agent conversation that created it, for the owner's list. */
  sourceAgentId: z.string().max(200).nullable(),
});
export type StandingIntentRow = z.infer<typeof StandingIntentRowSchema>;

/** What the owner's list and the agent tool show. Identities are shown, never matched, here. */
export interface StandingIntent {
  id: string;
  description: string;
  triggerKeywords: string[];
  scope: IntentScope;
  senderScope: IntentSenderScope;
  status: StandingIntentStatus;
  expiresAt: number;
  maxFires: number;
  fireCount: number;
  cooldownSeconds: number;
  lastFiredAt: number | null;
  createdAt: number;
}

type StoredChannelScope = ["v1", "channel" | "conversation", string, string, string];
type StoredSenderScope = ["v1", string, string, string];

function required(value: string, field: string, lowercase = false): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${field} is unavailable for this creating turn`);
  return lowercase ? normalized.toLowerCase() : normalized;
}
const accountOf = (accountId: string | undefined) => accountId?.trim() || "default";

export function encodeChannelScope(params: {
  scope: Exclude<IntentScope, "anywhere">;
  provider: string;
  accountId?: string;
  conversationId?: string;
}): string {
  const provider = required(params.provider, "channel identity", true);
  const identity =
    params.scope === "channel"
      ? provider
      : required(params.conversationId ?? "", "conversation identity");
  return JSON.stringify([
    "v1",
    params.scope,
    provider,
    accountOf(params.accountId),
    identity,
  ] satisfies StoredChannelScope);
}

export function encodeSenderScope(params: {
  provider: string;
  accountId?: string;
  senderId: string;
}): string {
  return JSON.stringify([
    "v1",
    required(params.provider, "channel identity", true),
    accountOf(params.accountId),
    required(params.senderId, "sender identity"),
  ] satisfies StoredSenderScope);
}

function parseScope(value: string | null, length: number): string[] | null {
  if (value === null) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length === length &&
      parsed[0] === "v1" &&
      parsed.every((entry): entry is string => typeof entry === "string" && entry.length > 0)
    )
      return parsed;
  } catch {
    // Falls through: an unreadable scope fails closed below.
  }
  return null;
}

/** Fail closed: a scope that cannot be read is treated as "never matches", not "everywhere". */
export function scopeOf(row: Pick<StandingIntentRow, "channelScope">): IntentScope | "invalid" {
  if (row.channelScope === null) return "anywhere";
  const parsed = parseScope(row.channelScope, 5);
  return parsed && (parsed[1] === "channel" || parsed[1] === "conversation")
    ? (parsed[1] as IntentScope)
    : "invalid";
}

export function toIntent(row: StandingIntentRow): StandingIntent {
  const scope = scopeOf(row);
  return {
    id: row.id,
    description: row.description,
    triggerKeywords: row.triggerKeywords,
    scope: scope === "invalid" ? "conversation" : scope,
    senderScope: row.senderScope === null ? "anyone" : "sender",
    status: row.status,
    expiresAt: row.expiresAt,
    maxFires: row.maxFires,
    fireCount: row.fireCount,
    cooldownSeconds: row.cooldownSeconds,
    lastFiredAt: row.lastFiredAt,
    createdAt: row.createdAt,
  };
}

function tokenize(text: string): string[] {
  return text.match(/[\p{L}\p{N}_-]+/gu) ?? [];
}
/** Scripts written without spaces between words: a whole run is one token, so match literally. */
const UNSPACED_SCRIPT_TERM =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

export const normalizeText = (text: string) => text.toLowerCase().normalize("NFC");

export interface PreparedPrompt {
  tokens: ReadonlySet<string>;
  text: string;
}
export function preparePrompt(prompt: string): PreparedPrompt | undefined {
  const text = normalizeText(prompt);
  const tokens = new Set(tokenize(text));
  return tokens.size ? { tokens, text } : undefined;
}

/** Every term of the keyword entry must match; unspaced-script terms match literally. */
export function keywordMatches(keyword: string, prompt: PreparedPrompt): boolean {
  const terms = tokenize(normalizeText(keyword));
  return (
    terms.length > 0 &&
    terms.every((term) =>
      UNSPACED_SCRIPT_TERM.test(term) ? prompt.text.includes(term) : prompt.tokens.has(term),
    )
  );
}
/** A candidate fires when every term of at least one configured keyword entry matches. */
export const triggerMatches = (
  row: Pick<StandingIntentRow, "triggerKeywords">,
  p: PreparedPrompt,
) => row.triggerKeywords.some((keyword) => keywordMatches(keyword, p));

function renderContext(intents: readonly Pick<StandingIntentRow, "description" | "createdAt">[]) {
  const lines = intents.map(
    (intent) =>
      `Standing intent (created ${new Date(intent.createdAt).toISOString().slice(0, 10)}): ${intent.description}`,
  );
  return `<standing_intents>\n${lines.join("\n")}\n</standing_intents>`;
}

export function fitsContext(
  intents: readonly Pick<StandingIntentRow, "description" | "createdAt">[],
): boolean {
  return (
    intents.length <= INTENT_INJECTION_MAX_COUNT &&
    renderContext(intents).length <= INTENT_INJECTION_MAX_CHARS
  );
}

/** The bounded hidden block placed before the person's message; undefined when nothing fired. */
export function buildContext(
  intents: readonly Pick<StandingIntentRow, "description" | "createdAt">[],
): string | undefined {
  const included: (typeof intents)[number][] = [];
  for (const intent of intents.slice(0, INTENT_INJECTION_MAX_COUNT)) {
    if (fitsContext([...included, intent])) included.push(intent);
  }
  return included.length ? renderContext(included) : undefined;
}
