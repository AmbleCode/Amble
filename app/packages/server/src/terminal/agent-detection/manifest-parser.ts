// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Minimal TOML reader for the Herdr detection manifests copied into ./manifests.
// Supports the subset those files use: bare keys, basic/literal strings,
// integers, booleans, arrays, inline tables and [[array-of-tables]] headers.

export interface TomlTable {
  [key: string]: TomlValue;
}
export type TomlValue = string | number | boolean | TomlValue[] | TomlTable;

export function parseToml(source: string): TomlTable {
  return new TomlReader(source).parseDocument();
}

class TomlReader {
  private index = 0;
  private readonly source: string;

  constructor(source: string) {
    this.source = source;
  }

  parseDocument(): TomlTable {
    const root: TomlTable = Object.create(null);
    let current = root;
    this.skipTrivia();
    while (!this.atEnd()) {
      if (this.startsWith("[[")) {
        const name = this.readArrayTableName();
        const existing = root[name];
        const list = Array.isArray(existing) ? (existing as TomlTable[]) : [];
        if (!Array.isArray(existing)) root[name] = list;
        const table: TomlTable = Object.create(null);
        list.push(table);
        current = table;
        this.skipTrivia();
        continue;
      }
      if (this.peek() === "[") {
        throw this.error("table sections other than [[rules]] are not supported");
      }
      const key = this.readKey();
      this.skipInlineWhitespace();
      this.expect("=");
      this.skipInlineWhitespace();
      current[key] = this.parseValue();
      this.skipTrivia();
    }
    return root;
  }

  private readArrayTableName(): string {
    this.expect("[[");
    const name = this.readKey();
    this.skipInlineWhitespace();
    this.expect("]]");
    return name;
  }

  private readKey(): string {
    const char = this.peek();
    if (char === '"') return this.readBasicString();
    if (char === "'") return this.readLiteralString();
    const start = this.index;
    while (!this.atEnd() && /[A-Za-z0-9_-]/.test(this.source[this.index]!)) {
      this.index += 1;
    }
    if (this.index === start) throw this.error("expected a key");
    return this.source.slice(start, this.index);
  }

  private parseValue(): TomlValue {
    const char = this.peek();
    if (char === '"') return this.readBasicString();
    if (char === "'") return this.readLiteralString();
    if (char === "[") return this.parseArray();
    if (char === "{") return this.parseInlineTable();
    if (this.startsWith("true")) {
      this.index += 4;
      return true;
    }
    if (this.startsWith("false")) {
      this.index += 5;
      return false;
    }
    return this.parseNumber();
  }

  private parseArray(): TomlValue[] {
    this.expect("[");
    const values: TomlValue[] = [];
    this.skipTrivia();
    while (!this.atEnd() && this.peek() !== "]") {
      values.push(this.parseValue());
      this.skipTrivia();
      if (this.peek() === ",") {
        this.index += 1;
        this.skipTrivia();
      } else if (this.peek() !== "]") {
        throw this.error("expected ',' or ']' in array");
      }
    }
    this.expect("]");
    return values;
  }

  private parseInlineTable(): TomlTable {
    this.expect("{");
    const table: TomlTable = Object.create(null);
    this.skipTrivia();
    while (!this.atEnd() && this.peek() !== "}") {
      const key = this.readKey();
      this.skipInlineWhitespace();
      this.expect("=");
      this.skipInlineWhitespace();
      table[key] = this.parseValue();
      this.skipTrivia();
      if (this.peek() === ",") {
        this.index += 1;
        this.skipTrivia();
      } else if (this.peek() !== "}") {
        throw this.error("expected ',' or '}' in inline table");
      }
    }
    this.expect("}");
    return table;
  }

  private parseNumber(): number {
    const match = /^-?\d+/.exec(this.source.slice(this.index));
    if (!match) throw this.error("expected a value");
    this.index += match[0].length;
    return Number(match[0]);
  }

  private readLiteralString(): string {
    this.expect("'");
    const end = this.source.indexOf("'", this.index);
    if (end === -1) throw this.error("unterminated literal string");
    const value = this.source.slice(this.index, end);
    this.index = end + 1;
    return value;
  }

  private readBasicString(): string {
    this.expect('"');
    let value = "";
    while (!this.atEnd()) {
      const char = this.source[this.index]!;
      this.index += 1;
      if (char === '"') return value;
      if (char !== "\\") {
        value += char;
        continue;
      }
      value += this.readEscape();
    }
    throw this.error("unterminated string");
  }

  private readEscape(): string {
    const char = this.source[this.index];
    if (char === undefined) throw this.error("unterminated escape");
    this.index += 1;
    switch (char) {
      case "b":
        return "\b";
      case "t":
        return "\t";
      case "n":
        return "\n";
      case "f":
        return "\f";
      case "r":
        return "\r";
      case '"':
        return '"';
      case "\\":
        return "\\";
      case "u":
        return this.readUnicodeEscape(4);
      case "U":
        return this.readUnicodeEscape(8);
      case "x":
        if (this.peek() === "{") return this.readBracedUnicodeEscape();
        throw this.error("unsupported \\x escape");
      default:
        return char;
    }
  }

  private readUnicodeEscape(length: number): string {
    const hex = this.source.slice(this.index, this.index + length);
    if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== length) {
      throw this.error("invalid unicode escape");
    }
    this.index += length;
    return String.fromCodePoint(Number.parseInt(hex, 16));
  }

  private readBracedUnicodeEscape(): string {
    this.index += 1;
    const end = this.source.indexOf("}", this.index);
    if (end === -1) throw this.error("unterminated \\x{...} escape");
    const hex = this.source.slice(this.index, end);
    if (!/^[0-9a-fA-F]+$/.test(hex)) throw this.error("invalid \\x{...} escape");
    this.index = end + 1;
    return String.fromCodePoint(Number.parseInt(hex, 16));
  }

  private skipTrivia(): void {
    while (!this.atEnd()) {
      const char = this.source[this.index]!;
      if (char === " " || char === "\t" || char === "\r" || char === "\n") {
        this.index += 1;
        continue;
      }
      if (char === "#") {
        while (!this.atEnd() && this.source[this.index] !== "\n") this.index += 1;
        continue;
      }
      break;
    }
  }

  private skipInlineWhitespace(): void {
    while (!this.atEnd() && /[ \t]/.test(this.source[this.index]!)) this.index += 1;
  }

  private expect(token: string): void {
    if (!this.startsWith(token)) throw this.error(`expected ${JSON.stringify(token)}`);
    this.index += token.length;
  }

  private startsWith(token: string): boolean {
    return this.source.startsWith(token, this.index);
  }

  private peek(): string | undefined {
    return this.source[this.index];
  }

  private atEnd(): boolean {
    return this.index >= this.source.length;
  }

  private error(message: string): Error {
    const line = this.source.slice(0, this.index).split("\n").length;
    return new Error(`TOML parse error on line ${line}: ${message}`);
  }
}
