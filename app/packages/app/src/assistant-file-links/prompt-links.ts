import { createMarkdownParser } from "@/utils/markdown-parser";
import { classifyAssistantFileLink } from "./parse";
import {
  splitPlainTextLinkSegments,
  type PlainTextLinkSegment,
  type PlainTextLinkSplitOptions,
} from "./plain-text-links";

// Questions remain plain text apart from links. Use the same Markdown link parser
// as chat without turning headings, lists or emphasis into a different layout.
const parser = createMarkdownParser({ linkify: false });
parser.inline.ruler.before("escape", "prompt_raw_escape", (state, silent) => {
  // Only link labels use Markdown escaping. Elsewhere a backslash is part of
  // the prompt (often a Windows separator), including before _ or parentheses.
  // Consume the next character too so an escaped '[' cannot start a link.
  if (state.level !== 0 || state.src[state.pos] !== "\\") return false;
  const end = Math.min(state.pos + 2, state.posMax);
  if (!silent) state.pending += state.src.slice(state.pos, end);
  state.pos = end;
  return true;
});
parser.inline.ruler.enableOnly([
  "text",
  "newline",
  "prompt_raw_escape",
  "escape",
  "backticks",
  "link",
]);

export function splitPromptLinkSegments(
  text: string,
  options: PlainTextLinkSplitOptions = {},
): PlainTextLinkSegment[] {
  const tokens = parser.parseInline(text, {})[0]?.children ?? [];
  const segments: PlainTextLinkSegment[] = [];
  let plainText = "";
  let link: { href: string; text: string } | null = null;
  const flushText = () => {
    segments.push(...splitPlainTextLinkSegments(plainText, options));
    plainText = "";
  };

  for (const token of tokens) {
    if (token.type === "link_open") {
      flushText();
      link = { href: token.attrGet("href") ?? "", text: "" };
    } else if (token.type === "link_close" && link) {
      const classification = classifyAssistantFileLink(link.href, options);
      segments.push({
        kind: "link",
        ...link,
        target: classification && classification.kind !== "external" ? "file" : "external",
      });
      link = null;
    } else if (link) {
      link.text += token.content;
    } else if (token.type === "code_inline") {
      flushText();
      // Keep code syntax literal and retain the existing bare-path/URL links.
      segments.push({ kind: "text", text: token.markup });
      segments.push(...splitPlainTextLinkSegments(token.content, options));
      segments.push({ kind: "text", text: token.markup });
    } else {
      plainText += token.type === "softbreak" || token.type === "hardbreak" ? "\n" : token.content;
    }
  }
  flushText();
  return segments;
}
