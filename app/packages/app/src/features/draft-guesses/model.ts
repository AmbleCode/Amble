// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// `askable`, `draftGuesses`, `PAUSE_DELAYS`, `DEFAULT_PAUSE_DELAY` in src/renderer/src/state/predictive.ts at 400e2399.
// Modified by Amble: host answers out-of-band `/guess-draft` requests through source inference.
export const MIN_DRAFT_CHARS = 3;
export const MAX_DRAFT_CHARS = 2000;
export const MAX_NEXT_CHARS = 60;
export const MAX_REPLY_CHARS = 200;
export const MAX_NEXT_GUESSES = 3;
export const MAX_REPLY_GUESSES = 3;

export const DRAFT_PAUSE_DELAYS_MS = [800, 1200, 2000, 3000, 5000] as const;
export type DraftPauseDelayMs = (typeof DRAFT_PAUSE_DELAYS_MS)[number];
export const DEFAULT_DRAFT_PAUSE_DELAY_MS: DraftPauseDelayMs = 1200;

export interface DraftGuessesResult {
  /** Short phrases that pick up where the draft ends (leading space kept when starting a word). */
  next: string[];
  /** Complete messages the draft likely intends. */
  replies: string[];
}

export function normalizeDraftPauseDelayMs(value: unknown): DraftPauseDelayMs {
  return (DRAFT_PAUSE_DELAYS_MS as readonly number[]).includes(Number(value))
    ? (Number(value) as DraftPauseDelayMs)
    : DEFAULT_DRAFT_PAUSE_DELAY_MS;
}

/** Whether a draft is askable: long enough to guess at, short enough to send whole, and not a slash/shell command. */
export function isDraftAskable(draft: string): boolean {
  const trimmed = draft.trim();
  if (trimmed.length < MIN_DRAFT_CHARS) return false;
  if ([...draft].length > MAX_DRAFT_CHARS) return false;
  const trimmedStart = draft.trimStart();
  if (trimmedStart.startsWith("/") || trimmedStart.startsWith("!")) return false;
  return true;
}

function readItemText(item: unknown): string {
  if (typeof item === "string") return item;
  if (item && typeof item === "object" && typeof (item as { text?: unknown }).text === "string") {
    return (item as { text: string }).text;
  }
  return "";
}

/** Parses the host's `sideAnswer` JSON into draft continuations (`next`) and whole-message completions (`replies`). */
export function parseDraftGuesses(answer: string | undefined | null): DraftGuessesResult {
  if (!answer) return { next: [], replies: [] };
  let decoded: unknown;
  try {
    decoded = JSON.parse(answer);
  } catch {
    return { next: [], replies: [] };
  }
  if (!decoded || typeof decoded !== "object") return { next: [], replies: [] };
  const record = decoded as { next?: unknown; replies?: unknown };

  const seenNext = new Set<string>();
  const next: string[] = [];
  if (Array.isArray(record.next)) {
    for (const item of record.next) {
      const raw = readItemText(item);
      const line = (/^\s/.test(raw) ? " " : "") + raw.trim().replace(/\s+/g, " ");
      if (!line.trim() || [...line].length > MAX_NEXT_CHARS || seenNext.has(line)) continue;
      seenNext.add(line);
      next.push(line);
      if (next.length >= MAX_NEXT_GUESSES) break;
    }
  }

  const seenReplies = new Set<string>();
  const replies: string[] = [];
  if (Array.isArray(record.replies)) {
    for (const item of record.replies) {
      const reply = readItemText(item).trim();
      if (!reply || [...reply].length > MAX_REPLY_CHARS) continue;
      const key = reply.toLocaleLowerCase();
      if (seenReplies.has(key)) continue;
      seenReplies.add(key);
      replies.push(reply);
      if (replies.length >= MAX_REPLY_GUESSES) break;
    }
  }

  return { next, replies };
}
