import { createMarkdownParser } from "@/utils/markdown-parser";

const parser = createMarkdownParser({ linkify: true });
const htmlParser = createMarkdownParser({ linkify: true }).set({ html: true });

/** Keep Amble's formulas and interactive HTML on their existing rendering owner. */
export function requiresAmbleMarkdownRenderer(source: string): boolean {
  if (!/[<$]/.test(source) && !source.includes("\\(") && !source.includes("\\[")) return false;
  const containsMath = (tokens: ReturnType<typeof parser.parse>): boolean =>
    tokens.some(
      (token) =>
        token.type === "math_inline" ||
        token.type === "math_block" ||
        (token.children !== null && containsMath(token.children)),
    );
  const containsHtml = (tokens: ReturnType<typeof parser.parse>): boolean =>
    tokens.some(
      (token) =>
        ((token.type === "html_inline" || token.type === "html_block") &&
          /<details\b|<img\b[^>]*\b(?:width|height|align)\s*=/i.test(token.content)) ||
        (token.children !== null && containsHtml(token.children)),
    );
  return (
    containsMath(parser.parse(source, {})) ||
    (source.includes("<") && containsHtml(htmlParser.parse(source, {})))
  );
}
