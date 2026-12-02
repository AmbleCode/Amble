/** Pure `@Bot` addressing for the Bots composer. No React, no I/O: unit tested on its own. */

export interface MentionBot {
  id: string;
  name: string;
}

export type MentionResolution =
  /** Not a mention (no leading `@`, or the `@` is mid-sentence): send as ordinary text. */
  | { kind: "none" }
  /** `@Bot message`: hand `rest` to `bot`. */
  | { kind: "routed"; bot: MentionBot; rest: string }
  /** `@Bot` with nothing after it: there is nothing to route. */
  | { kind: "empty"; bot: MentionBot }
  /** The name matches more than one bot; nothing is sent. */
  | { kind: "ambiguous"; query: string; matches: MentionBot[] }
  /** The name matches no bot; nothing is sent. */
  | { kind: "unknown"; query: string };

const SUGGESTION_LIMIT = 6;
/** A path or URL such as `@src/app.ts` is a file mention, never a bot name. */
const PATH_LIKE = /[/\\:.]/;

function fold(value: string): string {
  return value.trim().toLowerCase();
}

function named(bots: readonly MentionBot[]): MentionBot[] {
  return bots.filter((bot) => bot.name.trim());
}

/**
 * Only a message that STARTS with `@` is a mention. The name is matched exactly and
 * case-insensitively first (longest name wins, so "Research Bot" beats "Research"); otherwise the
 * first word must be a unique prefix of one bot's name.
 */
export function resolveMention(text: string, bots: readonly MentionBot[]): MentionResolution {
  const trimmed = text.trimStart();
  if (!trimmed.startsWith("@")) return { kind: "none" };
  const body = trimmed.slice(1);
  const folded = body.toLowerCase();
  const candidates = named(bots);

  let best: MentionBot[] = [];
  let bestLength = 0;
  for (const bot of candidates) {
    const name = fold(bot.name);
    if (!folded.startsWith(name)) continue;
    const next = body.charAt(name.length);
    if (next && !/\s/.test(next)) continue;
    if (name.length > bestLength) {
      best = [bot];
      bestLength = name.length;
    } else if (name.length === bestLength) best.push(bot);
  }
  if (best.length > 1)
    return { kind: "ambiguous", query: body.slice(0, bestLength), matches: best };
  if (best.length === 1) {
    const rest = body.slice(bestLength).trim();
    return rest ? { kind: "routed", bot: best[0], rest } : { kind: "empty", bot: best[0] };
  }

  const token = body.split(/\s+/, 1)[0] ?? "";
  if (!token || PATH_LIKE.test(token)) return { kind: "none" };
  const prefix = token.toLowerCase();
  const matches = candidates.filter((bot) => fold(bot.name).startsWith(prefix));
  if (matches.length === 0) return { kind: "unknown", query: token };
  if (matches.length > 1) return { kind: "ambiguous", query: token, matches };
  const rest = body.slice(token.length).trim();
  return rest ? { kind: "routed", bot: matches[0], rest } : { kind: "empty", bot: matches[0] };
}

/** The partial name being typed after a leading `@`, or null when none is being typed. */
export function mentionQuery(text: string, cursor = text.length): string | null {
  const at = text.length - text.trimStart().length;
  if (text.charAt(at) !== "@" || cursor <= at) return null;
  const query = text.slice(at + 1, cursor);
  return query.includes("\n") ? null : query;
}

/** Bots whose name starts with what has been typed, in roster order. */
export function suggestBots(
  query: string,
  bots: readonly MentionBot[],
  limit = SUGGESTION_LIMIT,
): MentionBot[] {
  const typed = query.trimStart().toLowerCase();
  return named(bots)
    .filter((bot) => fold(bot.name).startsWith(typed))
    .slice(0, limit);
}

/** The composer text after choosing a suggestion, ready for the message to follow. */
export function applySuggestion(text: string, bot: MentionBot): string {
  const at = text.length - text.trimStart().length;
  return `${text.slice(0, at)}@${bot.name.trim()} `;
}

/** The draft a routed message joins: existing text is kept, never replaced. */
export function stageMentionDraft(existing: string | undefined, rest: string): string {
  const current = existing?.trimEnd() ?? "";
  return current ? `${current}\n${rest}` : rest;
}

export function mentionErrorMessage(resolution: MentionResolution): string | null {
  switch (resolution.kind) {
    case "unknown":
      return `No bot is named "${resolution.query}". Pick a bot from the list after typing @, or remove the @. Nothing was sent. DOTS_MENTION_UNKNOWN`;
    case "ambiguous":
      return `"${resolution.query}" matches ${resolution.matches.length} bots. Type more of the name. Nothing was sent. DOTS_MENTION_AMBIGUOUS`;
    case "empty":
      return `Add a message after @${resolution.bot.name.trim()}. Nothing was sent. DOTS_MENTION_EMPTY`;
    default:
      return null;
  }
}
