import type MarkdownIt from "markdown-it";
import { createMarkdownParser } from "@/utils/markdown-parser";
import { classifyAssistantFileLink } from "./parse";

const URL_MATCHER: MarkdownIt = createMarkdownParser({ linkify: true });

export interface PlainTextLinkSplitOptions {
  workspaceRoot?: string;
}

export type PlainTextLinkTarget = "external" | "file";

export type PlainTextLinkSegment =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; href: string; target: PlainTextLinkTarget };

const LEADING_PUNCTUATION = /^[([{"'`<]+/;
const TRAILING_PUNCTUATION = new Set([")", "]", "}", ">", '"', "'", ",", ";", "!", "?", ".", ":"]);
const WHITESPACE_ONLY = /^\s+$/;

/**
 * Splits plain text into text and link runs.
 *
 * URLs come from linkify's own matcher, so trailing sentence punctuation stays
 * outside the link. File tokens are matched in the gaps between URLs with the
 * assistant file-link classifier and win over a fuzzy URL match, which is what
 * keeps `README.md` a workspace file instead of a link to http://readme.md.
 */
export function splitPlainTextLinkSegments(
  text: string,
  options: PlainTextLinkSplitOptions = {},
): PlainTextLinkSegment[] {
  if (!text) {
    return [];
  }

  const segments: PlainTextLinkSegment[] = [];
  const urlMatches = URL_MATCHER.linkify.match(text) ?? [];
  let cursor = 0;

  for (const match of urlMatches) {
    const matchText = text.slice(match.index, match.lastIndex);
    if (!matchText || isFileToken(matchText, options.workspaceRoot)) {
      continue;
    }
    appendText(segments, text.slice(cursor, match.index));
    segments.push({ kind: "link", text: matchText, href: match.url, target: "external" });
    cursor = match.lastIndex;
  }

  appendGapSegments(segments, text.slice(cursor), options.workspaceRoot);
  return segments;
}

function appendGapSegments(
  segments: PlainTextLinkSegment[],
  gap: string,
  workspaceRoot: string | undefined,
): void {
  for (const part of gap.split(/(\s+)/)) {
    if (!part) {
      continue;
    }
    if (WHITESPACE_ONLY.test(part)) {
      appendText(segments, part);
      continue;
    }

    const { prefix, core, suffix } = splitTokenPunctuation(part);
    if (core && isFileToken(core, workspaceRoot)) {
      appendText(segments, prefix);
      segments.push({ kind: "link", text: core, href: core, target: "file" });
      appendText(segments, suffix);
      continue;
    }

    appendText(segments, part);
  }
}

function isFileToken(value: string, workspaceRoot: string | undefined): boolean {
  const classification = classifyAssistantFileLink(value, { workspaceRoot });
  return classification !== null && classification.kind !== "external";
}

function splitTokenPunctuation(token: string): { prefix: string; core: string; suffix: string } {
  const prefix = token.match(LEADING_PUNCTUATION)?.[0] ?? "";
  let core = token.slice(prefix.length);
  let suffix = "";

  while (core.length > 0) {
    const char = core.charAt(core.length - 1);
    if (!TRAILING_PUNCTUATION.has(char)) {
      break;
    }
    if (char === ")" && countChar(core, "(") > countChar(core, ")")) {
      break;
    }
    suffix = `${char}${suffix}`;
    core = core.slice(0, -1);
  }

  return { prefix, core, suffix };
}

function countChar(value: string, char: string): number {
  let count = 0;
  for (const entry of value) {
    if (entry === char) {
      count += 1;
    }
  }
  return count;
}

function appendText(segments: PlainTextLinkSegment[], value: string): void {
  if (!value) {
    return;
  }
  const last = segments[segments.length - 1];
  if (last?.kind === "text") {
    last.text += value;
    return;
  }
  segments.push({ kind: "text", text: value });
}
