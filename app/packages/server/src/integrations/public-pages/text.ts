// One forward scan, including malformed/quoted tags; repeated '<' cannot
// trigger quadratic whole-document regex rescans.
function tagEnd(input: string, start: number): number {
  let quote = "";
  let end = start + 1;
  for (; end < input.length; end++) {
    const char = input[end]!;
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ">") break;
  }
  return end;
}

/** Static text only. This never creates a DOM, executes script or loads subresources. */
export function publicPageText(input: string, html: boolean): { title: string; text: string } {
  const decode = (value: string) =>
    value.replace(
      /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp);/gi,
      (original, code: string) => {
        if (!code.startsWith("#"))
          return (
            (
              { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " } as Record<
                string,
                string
              >
            )[code.toLowerCase()] ?? original
          );
        const point =
          code[1]?.toLowerCase() === "x"
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
          ? String.fromCodePoint(point)
          : "\ufffd";
      },
    );
  if (!html) return { title: "", text: input.replaceAll("\0", "").trim() };
  const lower = input.toLowerCase();
  const skip = new Set([
    "script",
    "style",
    "noscript",
    "template",
    "svg",
    "canvas",
    "iframe",
    "object",
    "title",
  ]);
  const parts: string[] = [];
  let title = "";
  let cursor = 0;
  while (cursor < input.length) {
    const start = input.indexOf("<", cursor);
    if (start < 0) {
      parts.push(input.slice(cursor));
      break;
    }
    parts.push(input.slice(cursor, start), " ");
    if (input.startsWith("<!--", start)) {
      const end = input.indexOf("-->", start + 4);
      if (end < 0) break;
      cursor = end + 3;
      continue;
    }
    const end = tagEnd(input, start);
    if (end === input.length) break;
    const tag = /^\s*([a-z][a-z0-9-]*)\b/i
      .exec(input.slice(start + 1, Math.min(end, start + 100)))?.[1]
      ?.toLowerCase();
    cursor = end + 1;
    if (tag && skip.has(tag)) {
      const close = lower.indexOf(`</${tag}`, cursor);
      if (close < 0) break;
      if (tag === "title" && !title)
        title = decode(input.slice(cursor, Math.min(close, cursor + 1000)))
          .replace(/[<>]/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 300);
      const closeEnd = input.indexOf(">", close);
      if (closeEnd < 0) break;
      cursor = closeEnd + 1;
    }
  }
  return {
    title,
    text: decode(parts.join("")).replaceAll("\0", " ").replace(/\s+/g, " ").trim(),
  };
}
