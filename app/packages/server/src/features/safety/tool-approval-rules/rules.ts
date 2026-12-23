// Per-tool approval rules. Based on Hermes Agent approval/tool_policy.py (MIT, Copyright (c) 2025
// Nous Research) at github.com/NousResearch/hermes-agent commits 5a39e847e, 46a12fd33, 9fcff9e4e and
// e86153950, changed for Amble's permission requests and host JSON file.
//
// A rule is a tool name or glob (`send_message`, `mcp__gmail__*`), optionally narrowed to one
// argument value: `send_message(target=telegram:*)` matches only calls whose `target` argument
// matches the value glob. An argument matches when any value it carries does: the whole (stripped)
// text, each element of a list or value of a nested object, and for a recipient list such as
// `"ok@a.example, Bob <bad@blocked.example>"` each item and its bare address, so a recipient cannot
// hide behind a co-recipient or a display name. A missing argument reads as empty.
//
// Two invariants: the strictest matching rule decides (deny, then ask, then allow; specificity never
// loosens a rule), and a policy that cannot be established blocks (see `ToolRulesUnavailable`).
import type { ToolApprovalVerb } from "@getpaseo/protocol/tool-approval-rules";

export type { ToolApprovalVerb } from "@getpaseo/protocol/tool-approval-rules";

const VERBS: ReadonlySet<unknown> = new Set<ToolApprovalVerb>(["allow", "ask", "deny"]);
const STRICTNESS: Record<ToolApprovalVerb, number> = { allow: 0, ask: 1, deny: 2 };

/** The rules cannot be read or understood. Callers block the call; they never run it. */
export class ToolRulesUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolRulesUnavailable";
  }
}

export interface ToolRule {
  /** The rule exactly as written, trimmed: the key in the file. */
  key: string;
  /** Lowercased tool glob. */
  tool: string;
  verb: ToolApprovalVerb;
  arg?: string;
  /** Lowercased value glob. */
  value?: string;
}

const TARGETED = /^(?<tool>[^()=]+)\((?<arg>[A-Za-z_]\w*)=(?<value>.*)\)$/s;
const RECIPIENT_SEPARATORS = /[,;]/;
// Maximal runs between address delimiters; one with an "@" is an address token. A bare
// character-class run never backtracks, so extraction stays linear on any length or nesting.
const ADDR_TOKEN = /[^\s<>,;:"()[\]]+/g;
const WHITESPACE_RUN = /\s+/g;
const SPACE_AROUND_ADDR_PUNCT = / ?([@.]) ?/g;

export function parseToolRule(key: unknown, value: unknown): ToolRule {
  const verb = typeof value === "string" ? value.trim().toLowerCase() : value;
  if (!VERBS.has(verb)) {
    throw new ToolRulesUnavailable(`rule ${JSON.stringify(key)} is not one of allow/ask/deny`);
  }
  if (typeof key !== "string" || key.trim() === "") {
    throw new ToolRulesUnavailable("a rule has an empty or non-text name");
  }
  const text = key.trim();
  if (!text.includes("(") && !text.includes(")")) {
    return { key: text, tool: text.toLowerCase(), verb: verb as ToolApprovalVerb };
  }
  const targeted = TARGETED.exec(text)?.groups;
  if (!targeted || targeted.tool!.trim() === "") {
    throw new ToolRulesUnavailable(
      `rule ${JSON.stringify(key)} is not 'tool' or 'tool(argument=glob)'`,
    );
  }
  return {
    key: text,
    tool: targeted.tool!.trim().toLowerCase(),
    verb: verb as ToolApprovalVerb,
    arg: targeted.arg!,
    value: targeted.value!.trim().toLowerCase(),
  };
}

/** Case-sensitive glob: `*`, `?`, `[set]` and `[!set]`. Iterative, so no input backtracks badly. */
export function globMatches(text: string, pattern: string): boolean {
  let t = 0;
  let p = 0;
  let starP = -1;
  let starT = 0;
  while (t < text.length) {
    const unit = p < pattern.length ? patternUnit(pattern, p) : null;
    if (unit && unit.kind === "star") {
      starP = p;
      starT = t;
      p = unit.next;
      continue;
    }
    if (unit && unitMatches(unit, text[t]!)) {
      t += 1;
      p = unit.next;
      continue;
    }
    if (starP === -1) return false;
    starT += 1;
    t = starT;
    p = patternUnit(pattern, starP)!.next;
  }
  while (p < pattern.length) {
    const unit = patternUnit(pattern, p)!;
    if (unit.kind !== "star") return false;
    p = unit.next;
  }
  return true;
}

type PatternUnit =
  | { kind: "star"; next: number }
  | { kind: "any"; next: number }
  | { kind: "char"; char: string; next: number }
  | { kind: "set"; chars: string; negate: boolean; next: number };

function patternUnit(pattern: string, at: number): PatternUnit {
  const ch = pattern[at]!;
  if (ch === "*") return { kind: "star", next: at + 1 };
  if (ch === "?") return { kind: "any", next: at + 1 };
  if (ch === "[") {
    let end = at + 1;
    if (pattern[end] === "!") end += 1;
    if (pattern[end] === "]") end += 1;
    while (end < pattern.length && pattern[end] !== "]") end += 1;
    if (end >= pattern.length) return { kind: "char", char: "[", next: at + 1 };
    let body = pattern.slice(at + 1, end);
    const negate = body.startsWith("!");
    if (negate) body = body.slice(1);
    return { kind: "set", chars: body, negate, next: end + 1 };
  }
  return { kind: "char", char: ch, next: at + 1 };
}

function unitMatches(unit: PatternUnit, ch: string): boolean {
  if (unit.kind === "any") return true;
  if (unit.kind === "char") return unit.char === ch;
  if (unit.kind !== "set") return false;
  let hit = false;
  for (let i = 0; i < unit.chars.length; i += 1) {
    if (unit.chars[i + 1] === "-" && i + 2 < unit.chars.length) {
      if (ch >= unit.chars[i]! && ch <= unit.chars[i + 2]!) hit = true;
      i += 2;
    } else if (unit.chars[i] === ch) hit = true;
  }
  return hit !== unit.negate;
}

/** Every text a rule's value glob is tried against for one argument value, cheapest first. */
function* argTexts(value: unknown): Generator<string> {
  if (value === undefined || value === null) yield "";
  else if (typeof value === "string") yield* stringTexts(value);
  else {
    yield stableJson(value);
    yield* nestedTexts(value);
  }
}

function* nestedTexts(value: unknown): Generator<string> {
  if (typeof value === "string") yield* stringTexts(value);
  else if (Array.isArray(value)) for (const item of value) yield* nestedTexts(item);
  else if (value && typeof value === "object") {
    for (const item of Object.values(value)) yield* nestedTexts(item);
  } else if (value === undefined || value === null) yield "";
  else yield stableJson(value);
}

function* stringTexts(text: string): Generator<string> {
  yield text;
  const stripped = text.trim();
  if (stripped !== text) yield stripped;
  // Display names, comments and quotes may hold separators ("Bob, Jr" <bad@x>, bad@x (Bob, Jr)), so
  // every address token is pulled out of the whole text rather than trusting the naive split below.
  if (text.includes("@")) {
    for (const source of [text, withoutCfws(text)]) {
      for (const match of source.matchAll(ADDR_TOKEN)) {
        const token = match[0];
        if (token.includes("@") && token !== stripped) yield token;
      }
    }
  }
  if (RECIPIENT_SEPARATORS.test(text)) {
    for (const part of text.split(RECIPIENT_SEPARATORS)) {
      const item = part.trim();
      if (item && item !== stripped) yield item;
    }
  }
}

/** `text` with RFC 5322 comments dropped and whitespace around `@` and `.` removed, in linear time. */
function withoutCfws(input: string): string {
  let text = input;
  if (text.includes("(")) {
    let out = "";
    let depth = 0;
    let quoted = false;
    let escaped = false;
    for (const ch of text) {
      if (escaped || ch === "\\") {
        escaped = !escaped;
        if (depth === 0) out += ch;
      } else if (quoted) {
        out += ch;
        quoted = ch !== '"';
      } else if (ch === "(") {
        depth += 1;
        if (depth === 1) out += " ";
      } else if (ch === ")" && depth > 0) {
        depth -= 1;
      } else if (depth === 0) {
        out += ch;
        quoted = ch === '"';
      }
    }
    text = out;
  }
  return text.replace(WHITESPACE_RUN, " ").replace(SPACE_AROUND_ADDR_PUNCT, "$1");
}

function stableJson(value: unknown): string {
  return JSON.stringify(sortKeys(value)) ?? "null";
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  }
  return value;
}

export function ruleMatches(rule: ToolRule, toolNames: readonly string[], args: unknown): boolean {
  if (!toolNames.some((name) => globMatches(name.toLowerCase(), rule.tool))) return false;
  if (rule.arg === undefined || rule.value === undefined) return true;
  const raw =
    args && typeof args === "object" && !Array.isArray(args)
      ? (args as Record<string, unknown>)[rule.arg]
      : undefined;
  for (const text of argTexts(raw)) {
    if (globMatches(text.toLowerCase(), rule.value)) return true;
  }
  return false;
}

export interface ToolRulesEvaluation {
  /** The strictest verb among the matching rules, or null when none matches. */
  verb: ToolApprovalVerb | null;
  /** The rules carrying that verb. */
  deciding: ToolRule[];
  /** Every matching rule in file order. */
  matched: ToolRule[];
}

/** The strictest matching rule decides: deny, then ask, then allow. */
export function evaluateToolRules(
  rules: readonly ToolRule[],
  toolNames: readonly string[],
  args: unknown,
): ToolRulesEvaluation {
  const matched = rules.filter((rule) => ruleMatches(rule, toolNames, args));
  if (matched.length === 0) return { verb: null, deciding: [], matched: [] };
  const verb = matched.reduce<ToolApprovalVerb>(
    (strictest, rule) => (STRICTNESS[rule.verb] > STRICTNESS[strictest] ? rule.verb : strictest),
    "allow",
  );
  return { verb, deciding: matched.filter((rule) => rule.verb === verb), matched };
}
