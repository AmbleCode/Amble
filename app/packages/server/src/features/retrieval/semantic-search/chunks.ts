import type { DeclarationSpan } from "./declarations.js";

export interface SourceChunk {
  line: number;
  endLine: number;
  text: string;
  context?: string;
}
function preferredBreaks(lines: string[], spans: DeclarationSpan[]) {
  const breaks = new Set<number>();
  spans.forEach((span) => {
    breaks.add(span.line - 1);
    breaks.add(span.endLine);
  });
  lines.forEach((line, index) => {
    if (
      /^\s*(?:export\s+)?(?:(?:default|async|public|private|protected|static|override|suspend)\s+)*(?:function|class|interface|enum|func|fun)\s+[A-Za-z_$]/.test(
        line,
      ) ||
      /^#{1,6}\s/.test(line)
    )
      breaks.add(index);
  });
  return breaks;
}
function containingDeclaration(spans: DeclarationSpan[], start: number) {
  return spans
    .filter((span) => span.line <= start + 1 && span.endLine > start + 1)
    .sort((first, second) => second.line - first.line || first.endLine - second.endLine)[0];
}
/** Exact contiguous source ranges; syntax declarations guide boundaries, never type analysis. */
export function chunkSource(text: string, spans: DeclarationSpan[] = []): SourceChunk[] {
  const lines = text.split(/\r?\n/);
  const boundaries = preferredBreaks(lines, spans);
  const chunks: SourceChunk[] = [];
  for (let start = 0; start < lines.length; ) {
    let end = start,
      size = 0;
    while (end < lines.length && end - start < 40 && size + lines[end]!.length <= 3000) {
      if (end > start && boundaries.has(end)) break;
      size += lines[end]!.length + 1;
      end++;
    }
    if (end === start) {
      start++;
      continue;
    }
    const content = lines.slice(start, end).join("\n");
    const declaration = containingDeclaration(spans, start);
    const context = declaration && declaration.line < start + 1 ? declaration.name : undefined;
    if (content.trim())
      chunks.push({
        line: start + 1,
        endLine: end,
        text: content,
        ...(context ? { context } : {}),
      });
    const overlaps =
      declaration && declaration.endLine > end && end - start > 5 && !boundaries.has(end);
    start = overlaps ? end - 5 : end;
  }
  return chunks;
}
export function sourcePassage(text: string, line: number, endLine: number) {
  if (line < 1 || endLine < line || endLine - line >= 40) return null;
  const lines = text.split(/\r?\n/);
  if (endLine > lines.length) return null;
  const content = lines.slice(line - 1, endLine).join("\n");
  if (!content.trim() || content.length > 3000) return null;
  return { line, endLine, text: content };
}
