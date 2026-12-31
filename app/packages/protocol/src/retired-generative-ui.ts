// COMPAT(retiredGenerativeUi): Generative UI shipped in 0.2.9 and was removed in 0.2.10 (owner
// decision 2026-12-31). Chats written by it stay readable: its ```ui and ```app blocks and the Bot
// card tool calls are turned into plain text, and the instructions it saved into an agent's system
// prompt are taken out. Nothing here draws, loads or runs anything.

/** The Bot card tools that no longer exist. Old chats and older computers still hold their calls. */
export const RETIRED_CARD_TOOLS = [
  "show_activity_report",
  "show_bar_chart",
  "show_checklist",
  "show_choices",
  "show_form",
  "show_image",
  "show_line_chart",
  "show_metrics",
  "show_notice",
  "show_page",
  "show_pie_chart",
  "show_places",
  "show_progress",
  "show_quote",
  "show_record",
  "show_review",
  "show_table",
] as const;

const CARD_TOOLS: ReadonlySet<string> = new Set(RETIRED_CARD_TOOLS);
const leaf = (name: string) => name.split(/__|[.:/]/).pop() ?? name;

export const isRetiredCardTool = (toolName: string): boolean => CARD_TOOLS.has(leaf(toolName));

const INSTRUCTIONS_MARKER = "[paseo-plugin-genui]";
const INSTRUCTIONS_END = "list of findings in it becomes ```ui.";

/** Removes the add-on's saved instructions, which told agents to write blocks nothing draws now. */
export function stripGenerativeUiInstructions(prompt: string): string {
  const start = prompt.indexOf(INSTRUCTIONS_MARKER);
  if (start < 0) return prompt;
  const end = prompt.indexOf(INSTRUCTIONS_END, start);
  const after = end < 0 ? "" : prompt.slice(end + INSTRUCTIONS_END.length);
  return [prompt.slice(0, start).trimEnd(), after.trimStart()].filter(Boolean).join("\n\n");
}

// ---------------------------------------------------------------------------------------------
// ```ui and ```app blocks

interface Token {
  kind: "string" | "number" | "word" | "punct";
  text: string;
  newline: boolean;
}

const TOKEN =
  /(\/\/[^\n]*)|("(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?)|(\d+(?:\.\d+)?)|(\$?[A-Za-z_]\w*)|(==|!=|<=|>=|&&|\|\||\S)|(\n)|[^\S\n]+/g;

const ESCAPES: Record<string, string> = { n: "\n", t: "\t" };

function unquote(raw: string): string {
  const quote = raw[0]!;
  const body = raw.length > 1 && raw.endsWith(quote) ? raw.slice(1, -1) : raw.slice(1);
  return body.replace(/\\(.)/g, (_, char: string) => ESCAPES[char] ?? char);
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let newline = true;
  for (const match of source.matchAll(TOKEN)) {
    const [, , string, number, word, punct, lineBreak] = match;
    if (lineBreak !== undefined) newline = true;
    if (string !== undefined) tokens.push({ kind: "string", text: unquote(string), newline });
    else if (number !== undefined) tokens.push({ kind: "number", text: number, newline });
    else if (word !== undefined) tokens.push({ kind: "word", text: word, newline });
    else if (punct !== undefined) tokens.push({ kind: "punct", text: punct, newline });
    else continue;
    newline = false;
  }
  return tokens;
}

/** What a block says: text, or a group of it (a component call, a list or an object). */
type Node = string | { list: boolean; items: Node[] };

// Named arguments that only say how something looks.
const LOOKS = new Set(
  "tone variant icon size color align justify gap width height format lang language cols columns open default step min max".split(
    " ",
  ),
);
const OPENERS: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
const CLOSERS = new Set(Object.values(OPENERS));
/** Deeper than any real card; stops a hostile block from exhausting the stack. */
const MAX_DEPTH = 20;

function readBlock(source: string): Node[] {
  const tokens = tokenize(source);
  const names = new Map<string, Node>();
  const shown: Node[] = [];
  let at = 0;

  const group = (close: string, list: boolean, depth: number): Node => {
    const items: Node[] = [];
    while (at < tokens.length) {
      const token = tokens[at]!;
      if (token.text === close && token.kind === "punct") {
        at += 1;
        break;
      }
      if (tokens[at + 1]?.text === ":" && (token.kind === "word" || token.kind === "string")) {
        at += 2;
        const value = one(depth);
        if (value !== null && !LOOKS.has(token.text)) items.push(value);
        continue;
      }
      const value = one(depth);
      if (value !== null) items.push(value);
    }
    return { list, items };
  };

  // One value. Operators and other punctuation read as nothing.
  const one = (depth: number): Node | null => {
    const token = tokens[at++];
    if (!token) return null;
    if (token.kind === "string" || token.kind === "number") return token.text;
    if (token.kind === "punct") {
      const close = OPENERS[token.text];
      if (close) return depth < MAX_DEPTH ? group(close, token.text === "[", depth + 1) : null;
      return null;
    }
    if (tokens[at]?.text === "(") {
      at += 1;
      return depth < MAX_DEPTH ? group(")", false, depth + 1) : null;
    }
    return names.get(token.text) ?? null;
  };

  while (at < tokens.length) {
    const token = tokens[at]!;
    if (token.kind === "word" && tokens[at + 1]?.text === "=") {
      at += 2;
      const value = one(0);
      if (value !== null) names.set(token.text, value);
      // The rest of a computed value belongs to this line.
      while (at < tokens.length && !tokens[at]!.newline) at += 1;
      continue;
    }
    const value = one(0);
    if (value !== null && !(token.kind === "punct" && CLOSERS.has(token.text))) shown.push(value);
  }
  // A block written as `root = Card(...)` has nothing on a line of its own.
  return shown.length > 0 ? shown : [...names.values()];
}

const flatten = (node: Node): string =>
  typeof node === "string" ? node : node.items.map(flatten).filter(Boolean).join(" · ");

const fenced = (code: string) => `\n\`\`\`\`\n${code}\n\`\`\`\`\n`;

function writeNode(node: Node, out: string[]): void {
  if (typeof node === "string") {
    if (node.trim()) out.push(node.includes("\n") ? fenced(node) : node);
    return;
  }
  // Rows of a table: one line each.
  if (node.list && node.items.every((item) => typeof item !== "string" && item.list)) {
    for (const row of node.items) {
      const cells = (row as Exclude<Node, string>).items.map(flatten);
      if (cells.length) out.push(cells.join(" | "));
    }
    return;
  }
  let line: string[] = [];
  const flush = () => {
    if (line.length) out.push(line.join(node.list ? " | " : " · "));
    line = [];
  };
  for (const item of node.items) {
    if (typeof item === "string" && !item.includes("\n")) {
      if (item.trim()) line.push(item);
    } else {
      flush();
      writeNode(item, out);
    }
  }
  flush();
}

/** Markdown line breaks, so each line stays on its own. */
const lines = (out: string[]) => out.join("  \n");

function uiText(body: string): string {
  const out: string[] = [];
  for (const node of readBlock(body)) writeNode(node, out);
  return lines(out) || "_Interactive card_";
}

function appText(body: string): string {
  const title = /<title>([^<]{1,120})<\/title>/i.exec(body)?.[1]?.trim();
  return `_Interactive app${title ? `: ${title}` : ""}_`;
}

const FENCE = /^([ \t]*)(`{3,}|~{3,})[ \t]*([^\s`]*)/;
/** How a card block starts, so a fence that only happens to be labelled `ui` is left as written. */
const CARD_START = /^\s*(?:\/\/|\$?[A-Za-z_]\w*\s*=(?!=)|[A-Z][A-Za-z]*\s*\()/;
const MAYBE_CARD = /(?:```|~~~)[ \t]*(?:ui|app)\b/i;

/** Replaces each ```ui and ```app block in a reply with the words in it. Other text is untouched. */
export function generativeUiToText(markdown: string): string {
  if (!MAYBE_CARD.test(markdown)) return markdown;
  const source = markdown.split("\n");
  const out: string[] = [];
  for (let index = 0; index < source.length; index++) {
    const open = FENCE.exec(source[index]!);
    if (!open) {
      out.push(source[index]!);
      continue;
    }
    const [, indent = "", marker = "```", label = ""] = open;
    const closing = new RegExp(`^[ \\t]*${marker[0]}{${marker.length},}\\s*$`);
    let close = index + 1;
    while (close < source.length && !closing.test(source[close]!)) close++;
    const dedent = new RegExp(`^[ \\t]{0,${indent.length}}`);
    const body = source
      .slice(index + 1, close)
      .map((line) => line.replace(dedent, ""))
      .join("\n");
    const language = label.toLowerCase();
    if (language === "ui" && CARD_START.test(body)) out.push(uiText(body));
    else if (language === "app" && body.trimStart().startsWith("<")) out.push(appText(body));
    else out.push(...source.slice(index, close + 1));
    index = close;
  }
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Bot card tool calls

// Fields that steer how a card looked or behaved, not what it said.
const HIDDEN = new Set(
  "basis tone statusTone changeTone mtime filled multiple other lat lon route artifactId id type required min max".split(
    " ",
  ),
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function words(value: unknown, depth = 0): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (depth > 4) return "";
  if (Array.isArray(value))
    return value
      .map((item) => words(item, depth + 1))
      .filter(Boolean)
      .join(", ");
  if (!isRecord(value)) return "";
  return Object.entries(value)
    .filter(([key]) => !HIDDEN.has(key))
    .map(([, item]) => words(item, depth + 1))
    .filter(Boolean)
    .join(" · ");
}

function itemLine(item: unknown): string {
  if (!isRecord(item)) return words(item);
  if (Array.isArray(item.cells)) return item.cells.map((cell) => words(cell)).join(" | ");
  const done = typeof item.done === "boolean" ? (item.done ? "✓ " : "○ ") : "";
  const name = item.label ?? item.name;
  if (typeof name !== "string") return done + words(item);
  const rest = Object.fromEntries(
    Object.entries(item).filter(([key]) => !["label", "name", "done"].includes(key)),
  );
  const detail =
    typeof item.target === "number" ? `${words(item.value)} / ${item.target}` : words(rest);
  return done + (detail ? `${name}: ${detail}` : name);
}

/** What a Bot card said, one fact to a line. Empty when the arguments hold no words. */
export function retiredCardText(args: unknown): string {
  if (!isRecord(args)) return "";
  const out: string[] = [];
  for (const [key, value] of Object.entries(args)) {
    if (HIDDEN.has(key)) continue;
    if (key === "columns" || key === "labels") {
      if (Array.isArray(value)) out.push(value.map((item) => words(item)).join(" | "));
    } else if (Array.isArray(value)) out.push(...value.map((item) => `- ${itemLine(item)}`));
    else {
      const text = words(value);
      if (text) out.push(text);
    }
  }
  return out.join("\n");
}
