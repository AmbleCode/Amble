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
