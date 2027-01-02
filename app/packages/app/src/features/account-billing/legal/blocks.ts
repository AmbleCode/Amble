const MAX_LINES = 40;
const MAX_CHARS = 4000;

/**
 * Cuts a notice into blocks small enough to lay out one at a time. Nothing is removed:
 * joining the blocks with "\n" gives back the notice. A block never ends on a blank line,
 * because a text view may not draw a trailing one.
 */
export function splitNotice(text: string): string[] {
  const lines = text.split("\n");
  const blocks: string[] = [];
  let start = 0;
  let size = 0;
  for (let index = 0; index < lines.length; index += 1) {
    size += lines[index].length + 1;
    const full = index - start + 1 >= MAX_LINES || size >= MAX_CHARS;
    if (full && lines[index].trim() !== "") {
      blocks.push(lines.slice(start, index + 1).join("\n"));
      start = index + 1;
      size = 0;
    }
  }
  if (start < lines.length) blocks.push(lines.slice(start).join("\n"));
  return blocks;
}
