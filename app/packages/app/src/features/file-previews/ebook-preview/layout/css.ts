import { LAYOUT_LIMITS } from "./limits";

export type CssUrlKind = "image" | "font";
export interface CssOptions {
  /** Optional presentation-only selector mapping after admission; standalone output stays unchanged. */
  selector?: (selector: string) => string;
  /** Maps a `url()` target to an admitted `data:` URL, or undefined to refuse it. */
  resolve(url: string, kind: CssUrlKind): string | undefined;
  maxBytes?: number;
  maxRules?: number;
}
export interface CssResult {
  css: string;
  /** What was removed, by reason (for diagnostics; never shown as rendered). */
  dropped: Record<string, number>;
}

class Scanner {
  i = 0;
  constructor(readonly s: string) {}
  get done() {
    return this.i >= this.s.length;
  }
}

function count(state: Record<string, number>, key: string) {
  state[key] = (state[key] ?? 0) + 1;
}

/** Skip whitespace and comments. */
function skipSpace(sc: Scanner): void {
  while (!sc.done) {
    const ch = sc.s[sc.i];
    if (ch === "/" && sc.s[sc.i + 1] === "*") {
      const end = sc.s.indexOf("*/", sc.i + 2);
      sc.i = end < 0 ? sc.s.length : end + 2;
    } else if (/\s/.test(ch)) sc.i += 1;
    else return;
  }
}
function skipString(sc: Scanner): void {
  const quote = sc.s[sc.i];
  sc.i += 1;
  while (!sc.done) {
    const ch = sc.s[sc.i];
    sc.i += 1;
    if (ch === "\\") sc.i += 1;
    else if (ch === quote || ch === "\n") return;
  }
}
/** Read up to (not including) one of `stops` at nesting depth zero, honoring strings and comments. */
function readUntil(sc: Scanner, stops: string): string {
  const start = sc.i;
  let depth = 0;
  while (!sc.done) {
    const ch = sc.s[sc.i];
    if (ch === '"' || ch === "'") skipString(sc);
    else if (ch === "/" && sc.s[sc.i + 1] === "*") {
      const end = sc.s.indexOf("*/", sc.i + 2);
      sc.i = end < 0 ? sc.s.length : end + 2;
    } else if (ch === "\\") sc.i += 2;
    else if (ch === "(" || ch === "[") {
      depth += 1;
      sc.i += 1;
    } else if (ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1);
      sc.i += 1;
    } else if (depth === 0 && stops.includes(ch)) break;
    else sc.i += 1;
  }
  return sc.s.slice(start, sc.i);
}
/** At a `{`: return the inner text and move past the matching `}`. */
function readBlock(sc: Scanner): string {
  sc.i += 1;
  const start = sc.i;
  let depth = 1;
  while (!sc.done) {
    const ch = sc.s[sc.i];
    if (ch === '"' || ch === "'") {
      skipString(sc);
      continue;
    }
    if (ch === "/" && sc.s[sc.i + 1] === "*") {
      const end = sc.s.indexOf("*/", sc.i + 2);
      sc.i = end < 0 ? sc.s.length : end + 2;
      continue;
    }
    if (ch === "\\") sc.i += 2;
    else {
      if (ch === "{") depth += 1;
      else if (ch === "}" && --depth === 0) {
        const inner = sc.s.slice(start, sc.i);
        sc.i += 1;
        return inner;
      }
      sc.i += 1;
    }
  }
  return sc.s.slice(start);
}

/** Decode CSS escapes so a hidden `\6a avascript:` is seen as what it is. */
export function decodeCssEscapes(value: string): string {
  return value.replace(
    /\\([0-9a-f]{1,6})\s?|\\([\s\S])/gi,
    (_m, hex: string | undefined, plain: string | undefined) => {
      if (plain !== undefined) return plain;
      const point = Number.parseInt(hex ?? "", 16);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    },
  );
}

const HARMFUL_VALUE =
  /expression\s*\(|javascript\s*:|vbscript\s*:|livescript\s*:|-moz-binding|behavior\s*:|@import|<\s*\/?\s*(?:script|style)|\bsrc\s*\(|image-set\s*\(|element\s*\(|paint\s*\(|cross-fade\s*\(/i;
const BLOCKED_PROPERTY =
  /^(?:-(?:webkit|moz|ms|o)-)?(?:animation|transition|scroll-timeline|view-timeline)(?:-[\w-]+)?$|^(?:-ms-)?behavior$|^-moz-binding$|^-webkit-user-modify$/i;
const URL_TOKEN = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]*))\s*\)/gi;
const FRAGMENT = /^#[\w.:-]+$/;
const PROPERTY = /^-?[a-z][\w-]*$|^--[\w-]+$/i;

/** `<` can end a style element, so it never leaves this module unescaped. */
const safeText = (value: string) => value.replace(/</g, "\\3c ");

interface DeclarationState {
  dropped: Record<string, number>;
}
interface SplitDeclaration {
  prop: string;
  value: string;
  important: boolean;
}

function splitDeclarations(text: string): SplitDeclaration[] {
  const sc = new Scanner(text);
  const out: SplitDeclaration[] = [];
  while (!sc.done) {
    skipSpace(sc);
    const raw = readUntil(sc, ";");
    sc.i += 1;
    const colon = raw.indexOf(":");
    if (colon < 1) continue;
    const prop = raw.slice(0, colon).trim().toLowerCase();
    let value = raw.slice(colon + 1).trim();
    const important = /!\s*important\s*$/i.test(value);
    if (important) value = value.replace(/!\s*important\s*$/i, "").trim();
    if (prop) out.push({ prop, value, important });
  }
  return out;
}

/** Rewrite every `url()`; return undefined if any cannot be admitted (the declaration is dropped). */
function rewriteUrls(value: string, kind: CssUrlKind, options: CssOptions): string | undefined {
  const tokens = [...value.matchAll(URL_TOKEN)];
  const mentions = (decodeCssEscapes(value).match(/url\s*\(/gi) ?? []).length;
  if (mentions !== tokens.length) return undefined;
  let result = value;
  for (const token of tokens) {
    const target = decodeCssEscapes((token[1] ?? token[2] ?? token[3] ?? "").trim());
    let replacement: string | undefined;
    if (FRAGMENT.test(target)) replacement = `url(${target})`;
    else if (!/^[a-z][a-z\d+.-]*:|^[/\\]{2}/i.test(target)) {
      // Only package-relative targets are ever offered to the resolver.
      const data = options.resolve(target, kind);
      if (data?.startsWith("data:") && !/["'()\\\s<>]/.test(data)) replacement = `url("${data}")`;
    }
    if (!replacement) return undefined;
    result = result.replace(token[0], () => replacement as string);
  }
  return result;
}

function cleanValue(
  prop: string,
  value: string,
  kind: CssUrlKind,
  options: CssOptions,
  state: DeclarationState,
): string | undefined {
  if (!value || value.length > 100_000) return undefined;
  if (HARMFUL_VALUE.test(decodeCssEscapes(value))) {
    count(state.dropped, "css-active-value");
    return undefined;
  }
  if (!/url\s*\(/i.test(decodeCssEscapes(value))) return safeText(value);
  if (prop.startsWith("--")) {
    count(state.dropped, "css-custom-url");
    return undefined;
  }
  const rewritten = rewriteUrls(value, kind, options);
  if (rewritten === undefined) {
    count(state.dropped, "css-url");
    return undefined;
  }
  return safeText(rewritten);
}

/** A declaration list (a `style` attribute or the inside of a rule). */
function cleanDeclarations(text: string, options: CssOptions, state: DeclarationState): string {
  const out: string[] = [];
  for (const { prop, value, important } of splitDeclarations(text).slice(
    0,
    LAYOUT_LIMITS.css.declarations,
  )) {
    if (!PROPERTY.test(prop)) continue;
    if (BLOCKED_PROPERTY.test(prop)) {
      count(
        state.dropped,
        prop.includes("animation") || prop.includes("transition")
          ? "css-animation"
          : "css-blocked-property",
      );
      continue;
    }
    const clean = cleanValue(prop, value, "image", options, state);
    if (clean) out.push(`${prop}:${clean}${important ? " !important" : ""}`);
  }
  return out.join(";");
}

const FONT_PROPS = new Set([
  "font-family",
  "font-style",
  "font-weight",
  "font-stretch",
  "font-display",
  "unicode-range",
  "font-variant",
  "font-feature-settings",
]);
function splitTopLevel(value: string, separator: string): string[] {
  const sc = new Scanner(value);
  const parts: string[] = [];
  while (!sc.done) {
    parts.push(readUntil(sc, separator));
    sc.i += 1;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}
function fontFace(block: string, options: CssOptions, state: DeclarationState): string {
  const kept: string[] = [];
  let sources: string[] = [];
  for (const { prop, value } of splitDeclarations(block)) {
    if (prop === "src") {
      for (const source of splitTopLevel(value, ",")) {
        if (!/^url\(/i.test(source)) {
          count(state.dropped, "font-local");
          continue;
        }
        const format = /format\(\s*["']?([\w-]+)["']?\s*\)/i.exec(source)?.[1];
        const url = rewriteUrls(source.replace(/\s*format\([^)]*\)/i, ""), "font", options);
        if (url) sources.push(`${url}${format ? ` format("${format}")` : ""}`);
        else count(state.dropped, "font-url");
      }
    } else if (FONT_PROPS.has(prop)) {
      const clean = cleanValue(prop, value, "font", options, state);
      if (clean) kept.push(`${prop}:${clean}`);
    }
  }
  sources = sources.slice(0, 6);
  if (!sources.length || !kept.some((d) => d.startsWith("font-family:"))) {
    count(state.dropped, "font-face-unusable");
    return "";
  }
  return `@font-face{${kept.join(";")};src:${sources.join(",")}}`;
}

const MEDIA = /^[\w\s\-:,()./<>=*+%]{1,400}$/;
function validSelector(selector: string): boolean {
  return (
    selector.length > 0 &&
    selector.length <= LAYOUT_LIMITS.css.selector &&
    !/>>|<|@/.test(selector) &&
    !hasControlCharacter(selector)
  );
}
function hasControlCharacter(value: string): boolean {
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    // Tab, line feed and carriage return are ordinary whitespace in a selector.
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) return true;
  }
  return false;
}

interface Run {
  options: CssOptions;
  state: DeclarationState;
  rules: number;
  bytes: number;
  maxBytes: number;
  maxRules: number;
  full: boolean;
}

function parseRules(source: string, run: Run, depth: number): string {
  const sc = new Scanner(source);
  const out: string[] = [];
  while (!sc.done && !run.full) {
    skipSpace(sc);
    if (sc.done) break;
    const prelude = readUntil(sc, "{;}").trim();
    if (sc.done) break;
    const stop = sc.s[sc.i];
    if (stop !== "{") {
      sc.i += 1;
      if (prelude.startsWith("@"))
        count(run.state.dropped, `@${/^@([-\w]+)/.exec(prelude)?.[1]?.toLowerCase() ?? "rule"}`);
      continue;
    }
    const rule = ruleFor(prelude, readBlock(sc), run, depth);
    if (!rule) continue;
    run.bytes += rule.length;
    if (++run.rules > run.maxRules || run.bytes > run.maxBytes) {
      run.full = true;
      count(run.state.dropped, "css-size");
      break;
    }
    out.push(rule);
  }
  return out.join("");
}

function ruleFor(prelude: string, block: string, run: Run, depth: number): string {
  if (prelude.startsWith("@")) {
    const name = /^@([-\w]+)/.exec(prelude)?.[1]?.toLowerCase() ?? "";
    if (name === "font-face") return fontFace(block, run.options, run.state);
    if (name === "media" && depth < 3 && MEDIA.test(prelude.slice(6))) {
      const inner = parseRules(block, run, depth + 1);
      return inner ? `${prelude.replace(/\s+/g, " ")}{${inner}}` : "";
    }
    count(run.state.dropped, `@${name}`);
    return "";
  }
  if (!validSelector(prelude)) {
    count(run.state.dropped, "css-selector");
    return "";
  }
  const declarations = cleanDeclarations(block, run.options, run.state);
  const selector = run.options.selector?.(prelude) ?? prelude;
  return declarations ? `${selector.replace(/\s+/g, " ")}{${declarations}}` : "";
}

/**
 * Rewrite one stylesheet into inert CSS. Active values, animations, `@import`, unknown at-rules and
 * every `url()` that does not resolve to an admitted data URL (or a `#fragment`) are removed; the
 * result cannot reference anything outside the document and cannot close its own style element.
 */
export function sanitizeCss(source: string, options: CssOptions): CssResult {
  const state: DeclarationState = { dropped: {} };
  const run: Run = {
    options,
    state,
    rules: 0,
    bytes: 0,
    maxBytes: options.maxBytes ?? LAYOUT_LIMITS.css.total,
    maxRules: options.maxRules ?? LAYOUT_LIMITS.css.rules,
    full: false,
  };
  const css = parseRules(source.replace(/^﻿/, ""), run, 0);
  return { css, dropped: state.dropped };
}

/** A `style="..."` attribute value, cleaned the same way. */
export function sanitizeStyleAttribute(text: string, options: CssOptions): CssResult {
  const state: DeclarationState = { dropped: {} };
  return { css: cleanDeclarations(text, options, state), dropped: state.dropped };
}

/** Leading `@charset` and `@import` statements (CSS only honors imports first). */
export function extractImports(source: string): { imports: string[]; rest: string } {
  const sc = new Scanner(source.replace(/^﻿/, ""));
  const imports: string[] = [];
  for (;;) {
    skipSpace(sc);
    const at = sc.i;
    if (!sc.s.startsWith("@", at)) break;
    const name = /^@([-\w]+)/.exec(sc.s.slice(at, at + 20))?.[1]?.toLowerCase();
    if (name !== "import" && name !== "charset") break;
    const statement = readUntil(sc, ";{");
    if (sc.s[sc.i] !== ";") {
      sc.i = at;
      break;
    }
    sc.i += 1;
    const href = name === "import" ? importHref(statement) : undefined;
    if (href) imports.push(href);
  }
  return { imports, rest: sc.s.slice(sc.i) };
}

const IMPORT_STATEMENT =
  /^@import\s+(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]*))\s*\)|"([^"]*)"|'([^']*)')\s*([^;]*)$/i;

/** The stylesheet an `@import` names, unless it is limited to a medium other than screen. */
function importHref(statement: string): string | undefined {
  const match = IMPORT_STATEMENT.exec(statement.trim());
  const condition = match?.[6]?.trim() ?? "";
  const href = match?.[1] ?? match?.[2] ?? match?.[3] ?? match?.[4] ?? match?.[5];
  if (!href || (condition && !/^(?:all|screen)$/i.test(condition))) return undefined;
  return decodeCssEscapes(href);
}
