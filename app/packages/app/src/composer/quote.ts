// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit):
// ChatQuote.blockquote and ChatQuote.inserting in ChatQuote.swift, and their tests
// (commit d5fb400cdcf6852d751c7ebe36990ca68271b9a8). Modified by Amble: TypeScript.

/**
 * `text` as a Markdown blockquote: every line gets `> `, blank lines a bare `>` so the quote
 * stays one block. Indentation is kept (code and nested lists), trailing spaces and surrounding
 * blank lines are dropped; text with nothing to quote gives "".
 */
export function blockquote(text: string): string {
  const lines = text.split(/\r\n|\r|\n/).map((line) => line.trimEnd());
  const first = lines.findIndex((line) => line !== "");
  if (first < 0) return "";
  let last = lines.length - 1;
  while (lines[last] === "") last -= 1;
  return lines
    .slice(first, last + 1)
    .map((line) => (line === "" ? ">" : `> ${line}`))
    .join("\n");
}

/** The draft with `text` quoted after whatever is typed, leaving an empty line for the reply. */
export function quoteIntoDraft(text: string, draft: string): string {
  const quote = blockquote(text);
  if (!quote) return draft;
  const kept = draft.trimEnd();
  return kept ? `${kept}\n\n${quote}\n\n` : `${quote}\n\n`;
}

// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// the numbered quoted-parts formats in src/renderer/src/state/quote.ts at 400e2399
// (partsEnvelope, parsePartsEnvelope, quotedMessage, parseQuotedMessage).
// Modified by Amble: no rooms or reply cards; one plain quote keeps the blockquote shape.

/** One quote waiting in the composer, with the note the person wrote under it. */
export interface ReplyReference {
  text: string;
  /** What the person says about this quote, sent under it. */
  comment?: string;
}

/** One numbered quote in a sent message: the quoted words and the comment under them. */
export interface QuotedPart {
  quote: string;
  comment: string;
}

/** Sent ahead of numbered quotes so the reader (and agent) sees plain Markdown and a reference. */
export const PARTS_MARKER = "[Replying to parts of earlier messages]";

function commentLines(comment: string | undefined): string[] {
  const lines = (comment ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""));
  const first = lines.findIndex((line) => line !== "");
  if (first < 0) return [];
  let last = lines.length - 1;
  while (lines[last] === "") last -= 1;
  return lines.slice(first, last + 1);
}

function escapingNextItem(message: string, count: number): string {
  const number = `${count + 1}`;
  return message.startsWith(`${number}. >`)
    ? `${number}\\${message.slice(number.length)}`
    : message;
}

export function partsEnvelope(
  parts: readonly { text: string; comment?: string }[],
  message: string,
): string {
  const lines = [PARTS_MARKER];
  let n = 0;
  for (const part of parts) {
    const quoted = blockquote(part.text);
    if (!quoted) continue;
    n++;
    const pad = " ".repeat(`${n}. `.length);
    const [first, ...rest] = quoted.split("\n");
    lines.push(`${n}. ${first}`, ...rest.map((line) => pad + line));
    const comment = commentLines(part.comment);
    if (comment.length) lines.push("", ...comment.map((line) => (line ? pad + line : "")));
    lines.push("");
  }
  if (!n) return message;
  return `${lines.join("\n")}\n${escapingNextItem(message, n)}`;
}

const unquoted = (line: string) => {
  const rest = line.slice(1);
  return rest.startsWith(" ") ? rest.slice(1) : rest;
};

function readQuoteItem(
  lines: readonly string[],
  start: number,
  head: string,
  pad: string,
): { quote: string; next: number } | null {
  if (!lines[start]?.startsWith(`${head}>`)) return null;
  const quote = [unquoted(lines[start]!.slice(head.length))];
  let i = start + 1;
  while (i < lines.length && lines[i]!.startsWith(`${pad}>`)) {
    quote.push(unquoted(lines[i++]!.slice(pad.length)));
  }
  return { quote: quote.join("\n"), next: i };
}

function readCommentItem(
  lines: readonly string[],
  start: number,
  pad: string,
): { comment: string; next: number } | null {
  const comment: string[] = [];
  let i = start;
  while (i < lines.length && lines[i] === "") {
    let next = i;
    while (next < lines.length && lines[next] === "") next++;
    if (next >= lines.length || !lines[next]!.startsWith(pad) || !lines[next]!.trim()) break;
    if (comment.length) for (let blank = i; blank < next; blank++) comment.push("");
    i = next;
    while (i < lines.length && lines[i]!.startsWith(pad) && lines[i]!.trim()) {
      comment.push(lines[i++]!.slice(pad.length));
    }
  }
  return comment.length ? { comment: comment.join("\n"), next: i } : null;
}

function readQuotedParts(lines: readonly string[]): { parts: QuotedPart[]; index: number } {
  const parts: QuotedPart[] = [];
  let i = 0;
  for (;;) {
    const head = `${parts.length + 1}. `;
    const pad = " ".repeat(head.length);
    if (parts.length && lines[i] === "" && lines[i + 1]?.startsWith(`${head}>`)) i++;
    const item = readQuoteItem(lines, i, head, pad);
    if (!item) break;
    const comment = readCommentItem(lines, item.next, pad);
    parts.push({ quote: item.quote, comment: comment?.comment ?? "" });
    i = comment?.next ?? item.next;
  }
  return { parts, index: i };
}

/** A sent message's numbered quotes, their comments and the person's own words; null when it isn't one. */
export function parsePartsEnvelope(
  content: string,
): { parts: QuotedPart[]; message: string } | null {
  if (!content.startsWith(`${PARTS_MARKER}\n`)) return null;
  const lines = content.slice(PARTS_MARKER.length + 1).split("\n");
  const { parts, index } = readQuotedParts(lines);
  if (!parts.length) return null;
  let i = index;
  if (i < lines.length) {
    if (lines[i] !== "") return null;
    i++;
  }
  const message = lines.slice(i).join("\n");
  const number = `${parts.length + 1}`;
  return {
    parts,
    message: message.startsWith(`${number}\\. >`)
      ? number + message.slice(number.length + 1)
      : message,
  };
}

/**
 * The text a chat sends for `message` with `quotes`: one plain quote stays a Markdown
 * blockquote, while several quotes or a note on any quote use the numbered format.
 */
export function quotedMessage(quotes: readonly ReplyReference[], message: string): string {
  const useful = quotes.filter((quote) => blockquote(quote.text));
  if (!useful.length) return message;
  if (useful.length === 1 && !useful[0]!.comment?.trim()) {
    return message ? `${blockquote(useful[0]!.text)}\n\n${message}` : blockquote(useful[0]!.text);
  }
  return partsEnvelope(useful, message);
}

/** A sent message's quoted parts and its own words, or null for any other message. */
export function parseQuotedMessage(
  content: string,
): { parts: QuotedPart[]; message: string } | null {
  return parsePartsEnvelope(content);
}

/** A short plain preview of a Markdown message, for a quote chip and card. */
export function quoteExcerpt(markdown: string, limit = 200): string {
  let inFence = false;
  const lines = markdown.split("\n").flatMap((raw) => {
    const line = raw.trim();
    if (/^(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      return [];
    }
    if (inFence) return [];
    const clean = line
      .replace(/^(?:>\s*)+/, "")
      .replace(/^(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+)/, "")
      .trim();
    return clean ? [clean] : [];
  });
  const clean = lines
    .join(" ")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ");
  return clean.length > limit ? `${clean.slice(0, limit).trim()}…` : clean;
}

/** Adds a quote unless the same passage is already waiting; a new note replaces an old one. */
export function addingQuote(
  quotes: readonly ReplyReference[],
  quote: ReplyReference,
): ReplyReference[] {
  const trimmed = quote.text.trim();
  if (!trimmed) return [...quotes];
  const index = quotes.findIndex((existing) => existing.text.trim() === trimmed);
  if (index < 0) return [...quotes, { ...quote, text: trimmed }];
  if (!quote.comment?.trim()) return [...quotes];
  const next = [...quotes];
  next[index] = { ...quotes[index]!, comment: quote.comment };
  return next;
}
