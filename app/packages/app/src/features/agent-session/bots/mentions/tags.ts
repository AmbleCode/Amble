/**
 * Pure `@Name` tagging for chat composers: find the tags in a message the person is sending, and
 * suggest names while they type. No React, no I/O: unit tested on its own.
 */

export interface TagTarget {
  /** Stable identity: one Bot or one worker. */
  key: string;
  name: string;
  kind: "bot" | "worker";
  /** The chat a tagged message goes to. Null for a Bot that has no chat yet. */
  serverId: string | null;
  agentId: string | null;
  /** Set for Bots only. */
  botId?: string;
  /** Set for Bots only: the saved mascot choice, so a list outside the Bots workspace draws it. */
  mascot?: string;
}

export interface ActiveTag {
  start: number;
  end: number;
  query: string;
}

export interface ExtractedTags {
  tags: TagTarget[];
  /** The message without its tags. */
  body: string;
  /** A tagged name that more than one Bot or worker answers to. */
  ambiguous: string | null;
}

const SUGGESTION_LIMIT = 6;
const NAME_LIMIT = 160;
/** A tag opens a message or follows a space or bracket, so `name@host` is never one. */
const TAG_LEAD = /[\s([]/;
/** What may follow a name. `@Ada.ts` and `@Ada/x` are paths, not tags. */
const TAG_TAIL = /^(?:$|\s|[,;:!?)\]](?!\w)|\.(?![\w/\\]))/;
const CODE_OR_QUOTE = /```[\s\S]*?(?:```|(?![\s\S]))|`[^`\n]*`|^[ \t]*>[^\n]*/gm;

function fold(value: string): string {
  return value.trim().toLowerCase();
}

function opensTag(text: string, at: number): boolean {
  return at === 0 || TAG_LEAD.test(text.charAt(at - 1));
}

/** The name being typed after the nearest `@` before the cursor, spaces included. */
export function findActiveTag(text: string, cursor = text.length): ActiveTag | null {
  const end = Math.max(0, Math.min(cursor, text.length));
  const before = text.slice(0, end);
  const start = before.lastIndexOf("@");
  if (start < 0 || !opensTag(before, start)) return null;
  const query = before.slice(start + 1);
  if (query.length > NAME_LIMIT || query.includes("\n") || /^\s/.test(query)) return null;
  return { start, end, query };
}

/** Targets whose name starts with what has been typed. */
export function matchTargets(
  query: string,
  targets: readonly TagTarget[],
  limit = SUGGESTION_LIMIT,
): TagTarget[] {
  const typed = query.toLowerCase();
  return targets
    .filter((target) => target.name.trim() && fold(target.name).startsWith(typed))
    .slice(0, limit);
}

/** The text after choosing a name, with the cursor's `@…` replaced by `@Name `. */
export function applyTag(text: string, tag: ActiveTag, name: string): string {
  const after = text.slice(tag.end).replace(/^[ \t]+/, "");
  return `${text.slice(0, tag.start)}@${name.trim()} ${after}`;
}

interface Span {
  start: number;
  end: number;
}

function removeSpans(text: string, spans: readonly Span[]): string {
  let body = "";
  let from = 0;
  for (const span of spans) {
    body += text.slice(from, span.start);
    from = span.end;
    const startsLine = /(?:^|\n)[ \t]*$/.test(body);
    // "@Ada, do it" and "@Ada: do it" read as an address, so its punctuation goes with it.
    if (startsLine && /^[,:]/.test(text.slice(from))) from += 1;
    if (startsLine || /[ \t]$/.test(body)) {
      while (text.charAt(from) === " " || text.charAt(from) === "\t") from += 1;
    }
    // "ask @Ada." keeps its full stop against the word before it.
    if (/^[.,;:!?)\]]/.test(text.slice(from))) body = body.replace(/[ \t]+$/, "");
  }
  return (body + text.slice(from)).trim();
}

/**
 * Every whole, exact (case-insensitive) name tagged in `text`; the longest name wins, so
 * "Research Bot" beats "Research". Anything else stays ordinary text, as do names inside code
 * and quoted lines.
 */
export function extractTags(text: string, targets: readonly TagTarget[]): ExtractedTags {
  const masked = text.replace(CODE_OR_QUOTE, (match) => match.replace(/[^\n]/g, " "));
  // Hermes has no `toSorted`; filter already returns a fresh array to sort in place.
  const byLength = targets
    .filter((target) => target.name.trim())
    .sort((a, b) => b.name.trim().length - a.name.trim().length);
  const tags = new Map<string, TagTarget>();
  const spans: Span[] = [];
  for (let at = masked.indexOf("@"); at >= 0; at = masked.indexOf("@", at + 1)) {
    if (!opensTag(masked, at)) continue;
    const matches = (target: TagTarget) => {
      const name = target.name.trim();
      const end = at + 1 + name.length;
      return (
        masked.slice(at + 1, end).toLowerCase() === name.toLowerCase() &&
        TAG_TAIL.test(masked.slice(end))
      );
    };
    const first = byLength.find(matches);
    if (!first) continue;
    const name = first.name.trim();
    const same = byLength.filter((target) => fold(target.name) === fold(name));
    if (same.length > 1) return { tags: [], body: text, ambiguous: name };
    tags.set(first.key, first);
    const end = at + 1 + name.length;
    spans.push({ start: at, end });
    at = end - 1;
  }
  if (!spans.length) return { tags: [], body: text, ambiguous: null };
  return { tags: [...tags.values()], body: removeSpans(text, spans), ambiguous: null };
}
