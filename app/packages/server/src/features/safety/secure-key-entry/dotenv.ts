// Adapted from bb (https://github.com/get-bb/bb), plugins/secrets/src/dotenv.ts at
// feac1ee3f2bd688486932c96b30e91faefe5bd5f. MIT License; see README.md.
//
// Every error here has a fixed message: the input is a secret-bearing file plus secret values,
// so nothing read from either may appear in an exception.

export type DotenvFailure = "duplicate_names" | "multiline_values" | "unsupported_value";

export class DotenvError extends Error {
  constructor(readonly code: DotenvFailure) {
    super(code);
    this.name = "DotenvError";
  }
}

function assignmentPattern(name: string): RegExp {
  return new RegExp(`^(\\s*(?:export\\s+)?${name}\\s*=\\s*)(.*)$`, "u");
}

const ANY_ASSIGNMENT_PATTERN = /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/u;

function hasClosingQuote(value: string, quote: "'" | '"'): boolean {
  let escaped = false;
  for (let index = 1; index < value.length; index += 1) {
    const character = value[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote === '"' && character === "\\") {
      escaped = true;
      continue;
    }
    if (character === quote) return true;
  }
  return false;
}

function assertReconcilable(content: string, names: readonly string[]): void {
  const lines = content.split(/\r?\n/u);
  for (const line of lines) {
    const value = ANY_ASSIGNMENT_PATTERN.exec(line)?.[1] ?? "";
    const quote = value[0];
    if ((quote === "'" || quote === '"') && !hasClosingQuote(value, quote))
      throw new DotenvError("multiline_values");
  }
  for (const name of names) {
    const pattern = assignmentPattern(name);
    if (lines.filter((line) => pattern.test(line)).length > 1)
      throw new DotenvError("duplicate_names");
  }
}

function encodeValue(value: string): string {
  if (!value.includes("'")) return `'${value}'`;
  if (!value.includes('"') && !/\\[nr]/u.test(value)) return `"${value}"`;
  if (value === value.trim() && !value.includes("#") && !/^['"]/u.test(value)) return value;
  throw new DotenvError("unsupported_value");
}

/** The ` # comment` after a value, which an update keeps. */
function trailingComment(rest: string): string {
  let quote: "'" | '"' | null = null;
  let escaped = false;
  for (let index = 0; index < rest.length; index += 1) {
    const character = rest[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\" && quote === '"') {
      escaped = true;
      continue;
    }
    // Only a value that opens with a quote is quoted; an apostrophe inside a bare value is text.
    if ((character === "'" || character === '"') && (quote !== null || index === 0)) {
      if (quote === null) quote = character;
      else if (quote === character) quote = null;
      continue;
    }
    if (character !== "#" || quote !== null || index === 0) continue;
    if (!/\s/u.test(rest[index - 1] ?? "")) continue;
    let suffixStart = index;
    while (suffixStart > 0 && /\s/u.test(rest[suffixStart - 1] ?? "")) suffixStart -= 1;
    return rest.slice(suffixStart);
  }
  return "";
}

/** `content` with every name in `values` set: updated in place, or appended. Other lines stay. */
export function reconcileDotenv(content: string, values: ReadonlyMap<string, string>): string {
  const names = [...values.keys()];
  assertReconcilable(content, names);
  const lineEnding = content.includes("\r\n") ? "\r\n" : "\n";
  const endedWithNewline = content.endsWith("\n");
  const lines = content.length === 0 ? [] : content.split(/\r?\n/u);
  if (endedWithNewline) lines.pop();

  const missing = new Set(names);
  const next = lines.map((line) => {
    for (const name of names) {
      const match = assignmentPattern(name).exec(line);
      if (!match) continue;
      missing.delete(name);
      return `${match[1]}${encodeValue(values.get(name) ?? "")}${trailingComment(match[2] ?? "")}`;
    }
    return line;
  });
  for (const name of missing) next.push(`${name}=${encodeValue(values.get(name) ?? "")}`);

  const joined = next.join(lineEnding);
  if (joined.length === 0) return "";
  return `${joined}${endedWithNewline || missing.size > 0 ? lineEnding : ""}`;
}
