/**
 * The host runs one program with its arguments and no shell, so the field splits the line the
 * same way: whitespace separates, quotes group, nothing else is interpreted.
 */
export function parseCommandLine(line: string): { program: string; args: string[] } | null {
  const parts: string[] = [];
  let current: string | null = null;
  let quote: '"' | "'" | null = null;
  for (const character of line.trim()) {
    if (quote) {
      if (character === quote) quote = null;
      else current += character;
      continue;
    }
    // Shell syntax would be passed to the program literally, so it is refused.
    if ("|&;<>`\r\n".includes(character)) return null;
    if (character === '"' || character === "'") {
      quote = character;
      current ??= "";
    } else if (/\s/.test(character)) {
      if (current !== null) parts.push(current);
      current = null;
    } else {
      current = (current ?? "") + character;
    }
  }
  if (quote) return null;
  if (current !== null) parts.push(current);
  const [program, ...args] = parts;
  return program ? { program, args } : null;
}

/** The editable form of a saved command. `parseCommandLine` reads it back unchanged. */
export function formatCommandLine(program: string, args: readonly string[]): string {
  return [program, ...args]
    .map((part) => {
      if (part.length > 0 && !/[\s"'|&;<>`]/.test(part)) return part;
      if (!part.includes('"')) return `"${part}"`;
      if (!part.includes("'")) return `'${part}'`;
      return part
        .split('"')
        .map((piece) => `"${piece}"`)
        .join(`'"'`);
    })
    .join(" ");
}
