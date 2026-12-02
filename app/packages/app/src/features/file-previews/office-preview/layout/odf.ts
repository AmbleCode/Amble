import { Buffer } from "buffer";
import { OFFICE_LIMITS, OfficeReadError } from "../model";
import { parseOfficeXml, type XmlBudget, type XmlNode } from "../xml";
import { rasterPixels } from "./image-budget";
import { LAYOUT_LIMITS } from "./package";

/**
 * OpenDocument (ODT/ODP) layout renderer. It reads `content.xml` and `styles.xml` from an already
 * validated package map and returns inert, standalone HTML: every text node and attribute value is
 * escaped, every CSS value passes a strict validator, links have no href and images are data URLs
 * taken from the package. Nothing here fetches, executes or evaluates package content.
 *
 * Fidelity boundary: text flows in page-sized sections, so pagination follows explicit page breaks
 * and master-page changes; automatic page breaks, columns beyond section columns, tracked changes,
 * charts and 3D scenes are not reproduced. Anything dropped or approximated increments `partial`.
 */
export interface OdfLayout {
  body: string;
  width: number;
  pages: number;
  partial: number;
}
export interface OdfLayoutReport extends OdfLayout {
  /** What was skipped or approximated, by kind (sums to `partial`). */
  unsupported: Record<string, number>;
}

type Props = Record<string, string>;
interface StyleDef {
  parent?: string;
  props: Props;
  list?: string;
  master?: string;
}
interface Book {
  named: Map<string, StyleDef>;
  autoContent: Map<string, StyleDef>;
  autoStyles: Map<string, StyleDef>;
  defaults: Map<string, Props>;
  lists: Map<string, XmlNode>;
  layouts: Map<string, Props>;
  masters: Map<string, XmlNode>;
  defs: Map<string, XmlNode>;
  fonts: Map<string, string>;
  firstMaster?: string;
}
interface Ctx {
  files: Map<string, Uint8Array>;
  book: Book;
  rules: string[];
  ruleIds: Map<string, string>;
  report: Map<string, number>;
  images: { count: number; pixels: number; cache: Map<string, string | undefined> };
  cells: number;
  tablePlan: { rows: number; cells: number; work: number; text: number; depth: number };
  fragmentLengths: WeakMap<string[], number>;
  fragmentWork: number;
  notes: string[];
  page: { number: number; count: number };
  scope: "content" | "styles";
  gradients: number;
  inList: boolean;
  listLevel: number;
  listIndent: number;
  listCounters: Map<string, number>;
  listStack: string[];
  fontBytes: number;
}
type Renderer = (ctx: Ctx, node: XmlNode) => string;

/** Bound intermediate collections before either storing another fragment or joining them. */
function checkFragmentBudget(ctx: Ctx, length: number): void {
  if (
    !Number.isSafeInteger(length) ||
    length > LAYOUT_LIMITS.html ||
    ctx.fragmentWork + length > LAYOUT_LIMITS.html * 8
  )
    throw new OfficeReadError("OFFICE_LIMIT");
}
function reserveFragment(ctx: Ctx, length: number): void {
  checkFragmentBudget(ctx, length);
  ctx.fragmentWork += length;
}
function appendFragment(ctx: Ctx, out: string[], fragment: string): void {
  const length = (ctx.fragmentLengths.get(out) ?? 0) + fragment.length;
  if (length > LAYOUT_LIMITS.html) throw new OfficeReadError("OFFICE_LIMIT");
  reserveFragment(ctx, fragment.length);
  ctx.fragmentLengths.set(out, length);
  out.push(fragment);
}
function joinFragments(ctx: Ctx, out: readonly string[]): string {
  let length = 0;
  for (const fragment of out) {
    length += fragment.length;
    if (length > LAYOUT_LIMITS.html) throw new OfficeReadError("OFFICE_LIMIT");
  }
  reserveFragment(ctx, length);
  return out.join("");
}

// ---------------------------------------------------------------------------------------------
// Values: lengths, colors and text are validated before they can reach HTML or CSS.
// ---------------------------------------------------------------------------------------------

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
const round = (n: number) => Math.round(n * 100) / 100;
const px = (n: number) => `${round(n)}px`;

const LENGTH = /^(-?(?:\d+\.?\d*|\.\d+))(cm|mm|in|pt|pc|px|%)?$/i;
const PX_PER: Record<string, number> = {
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  in: 96,
  pt: 96 / 72,
  pc: 16,
  px: 1,
};
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function parseLength(value: string | undefined): { n: number; unit: string } | undefined {
  const match = value ? LENGTH.exec(value.trim()) : null;
  if (!match) return undefined;
  const n = Number(match[1]);
  if (!Number.isFinite(n) || Math.abs(n) > 100_000) return undefined;
  return { n, unit: (match[2] ?? "px").toLowerCase() };
}

/** ODF length to CSS pixels (96 dpi). Percentages need a base; unknown input gives undefined. */
export function lengthToPx(value: string | undefined, percentBase?: number): number | undefined {
  const parsed = parseLength(value);
  if (!parsed) return undefined;
  if (parsed.unit === "%")
    return percentBase === undefined ? undefined : (parsed.n * percentBase) / 100;
  return parsed.n * PX_PER[parsed.unit];
}

const cssLen = (value: string | undefined) => {
  const parsed = parseLength(value);
  return parsed ? `${round(parsed.n)}${parsed.unit}` : undefined;
};
const cssColor = (value: string | undefined) => {
  const v = value?.trim().toLowerCase();
  if (v === "transparent") return v;
  return v && COLOR.test(v) ? v : undefined;
};
function rgba(color: string, alpha: number): string {
  const hex =
    color.length === 4 ? color.replace(/[0-9a-f]/gi, (c) => c + c).slice(1) : color.slice(1);
  const n = Number.parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${round(Math.min(1, Math.max(0, alpha)))})`;
}
const percent = (value: string | undefined) => {
  const m = value ? /^(\d+(?:\.\d+)?)%$/.exec(value.trim()) : null;
  return m ? Math.min(100, Number(m[1])) / 100 : undefined;
};
const BORDER_STYLES = new Set([
  "none",
  "solid",
  "dashed",
  "dotted",
  "double",
  "groove",
  "ridge",
  "inset",
  "outset",
]);
function cssBorder(value: string | undefined): string | undefined {
  const v = value?.trim().toLowerCase();
  if (!v) return undefined;
  if (v === "none" || v === "hidden") return "none";
  let width: string | undefined;
  let style: string | undefined;
  let color: string | undefined;
  for (const token of v.split(/\s+/)) {
    if (BORDER_STYLES.has(token)) style = token;
    else if (cssColor(token)) color = cssColor(token);
    else if (cssLen(token)) width = cssLen(token);
    else return undefined;
  }
  return `${width ?? "1px"} ${style ?? "solid"} ${color ?? "#000000"}`;
}
/** A CSS string literal that cannot end its string, its rule or its style element. */
const CSS_UNSAFE = new Set(["\\", '"', "<", ">", "&"]);
function cssString(value: string): string {
  let out = "";
  for (const ch of value.slice(0, 40)) {
    const code = ch.charCodeAt(0);
    out += CSS_UNSAFE.has(ch) || code < 32 ? `\\${code.toString(16)} ` : ch;
  }
  return `"${out}"`;
}
const safeFamily = (name: string) =>
  name
    .replace(/[^\w .-]/g, "")
    .trim()
    .slice(0, 80);
const kids = (node: XmlNode, name: string) => node.children.filter((c) => c.name === name);
const first = (node: XmlNode | undefined, name: string) =>
  node?.children.find((c) => c.name === name);
const elements = (node: XmlNode | undefined) =>
  (node?.children ?? []).filter((c) => c.name !== "#text");
const attr = (node: XmlNode | undefined, name: string) => node?.attributes[name];

function unsupported(ctx: Ctx, kind: string): void {
  ctx.report.set(kind, (ctx.report.get(kind) ?? 0) + 1);
}
/** The visible marker for something not drawn. It does not count; `fallback` counts and marks. */
function fallbackMarker(kind: string, extra = ""): string {
  return `<span class="odf-fallback" data-odf-fallback="${esc(kind.replace(/[^\w:-]/g, ""))}"${extra}></span>`;
}
function fallback(ctx: Ctx, kind: string, extra = ""): string {
  unsupported(ctx, kind);
  return fallbackMarker(kind, extra);
}

// ---------------------------------------------------------------------------------------------
// Style book: named, automatic and default styles with bounded parent chains.
// ---------------------------------------------------------------------------------------------

const GROUPS: Record<string, string> = {
  "style:text-properties": "text",
  "style:paragraph-properties": "para",
  "style:table-properties": "table",
  "style:table-column-properties": "col",
  "style:table-row-properties": "row",
  "style:table-cell-properties": "cell",
  "style:graphic-properties": "gfx",
  "style:drawing-page-properties": "page",
  "style:section-properties": "section",
  "style:page-layout-properties": "layout",
  "style:header-footer-properties": "hf",
};
const DEFINITIONS = new Set([
  "draw:gradient",
  "draw:fill-image",
  "draw:hatch",
  "draw:stroke-dash",
  "draw:marker",
]);
const MAX_PARENT_DEPTH = 16;

function readProps(node: XmlNode): Props {
  const props: Props = {};
  for (const child of node.children) {
    const group = GROUPS[child.name];
    if (!group) continue;
    for (const [key, value] of Object.entries(child.attributes)) props[`${group}|${key}`] = value;
    const columns = first(child, "style:columns");
    if (columns)
      for (const [key, value] of Object.entries(columns.attributes))
        props[`${group}|columns:${key}`] = value;
  }
  return props;
}
const styleKey = (family: string, name: string) => `${family}\u0000${name}`;

function indexStyle(map: Map<string, StyleDef>, node: XmlNode): void {
  const family = attr(node, "style:family");
  const name = attr(node, "style:name");
  if (!family || !name) return;
  map.set(styleKey(family, name), {
    parent: attr(node, "style:parent-style-name"),
    props: readProps(node),
    list: attr(node, "style:list-style-name"),
    master: attr(node, "style:master-page-name"),
  });
}

function indexContainer(
  book: Book,
  container: XmlNode | undefined,
  automatic: Map<string, StyleDef>,
) {
  for (const node of elements(container)) {
    const name = attr(node, "style:name") ?? attr(node, "draw:name");
    if (node.name === "style:style") indexStyle(automatic, node);
    else if (node.name === "style:default-style") {
      const family = attr(node, "style:family");
      if (family) book.defaults.set(family, readProps(node));
    } else if (node.name === "text:list-style" && name) book.lists.set(name, node);
    else if (node.name === "style:page-layout" && name) book.layouts.set(name, readLayout(node));
    else if (DEFINITIONS.has(node.name) && name) book.defs.set(`${node.name}\u0000${name}`, node);
    else if (node.name === "style:master-page" && name) {
      book.masters.set(name, node);
      book.firstMaster ??= name;
    }
  }
}
function readLayout(node: XmlNode): Props {
  const props = readProps(node);
  for (const part of ["style:header-style", "style:footer-style"]) {
    const holder = first(node, part);
    const target = part === "style:header-style" ? "header" : "footer";
    if (holder) for (const [k, v] of Object.entries(readProps(holder))) props[`${target}|${k}`] = v;
  }
  return props;
}

function fontStack(face: XmlNode): string | undefined {
  const family = safeFamily(
    (attr(face, "svg:font-family") ?? attr(face, "style:name") ?? "").replace(/['"]/g, ""),
  );
  if (!family) return undefined;
  const generic: Record<string, string> = {
    roman: "serif",
    swiss: "sans-serif",
    modern: "monospace",
    decorative: "fantasy",
    script: "cursive",
    system: "system-ui",
  };
  const fallbackFamily = generic[attr(face, "style:font-family-generic") ?? ""];
  return `'${family}'${fallbackFamily ? `, ${fallbackFamily}` : ""}`;
}

const FONT_MIME: Record<string, string> = {
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
};
const MAX_FONTS_BYTES = 6 * 1024 * 1024;

function embedFont(ctx: Ctx, face: XmlNode): void {
  const href = attr(first(first(face, "svg:font-face-src"), "svg:font-face-uri"), "xlink:href");
  const family = fontStack(face)?.split(",")[0];
  const path = href ? packagePath(href) : undefined;
  const data = path ? ctx.files.get(path) : undefined;
  const mime = path ? FONT_MIME[path.split(".").at(-1)?.toLowerCase() ?? ""] : undefined;
  if (!data || !mime || !family) return;
  if ((ctx.fontBytes += data.length) > MAX_FONTS_BYTES) {
    unsupported(ctx, "font-budget");
    return;
  }
  ctx.rules.push(
    `@font-face{font-family:${family};src:url(data:${mime};base64,${Buffer.from(data).toString("base64")})}`,
  );
}

function indexFonts(ctx: Ctx, decls: XmlNode | undefined): void {
  for (const face of decls ? kids(decls, "style:font-face") : []) {
    const name = attr(face, "style:name");
    const stack = fontStack(face);
    if (name && stack) ctx.book.fonts.set(name, stack);
    embedFont(ctx, face);
  }
}

function newBook(): Book {
  return {
    named: new Map(),
    autoContent: new Map(),
    autoStyles: new Map(),
    defaults: new Map(),
    lists: new Map(),
    layouts: new Map(),
    masters: new Map(),
    defs: new Map(),
    fonts: new Map(),
  };
}

function lookup(ctx: Ctx, family: string, name: string): StyleDef | undefined {
  const key = styleKey(family, name);
  const { book } = ctx;
  if (ctx.scope === "content")
    return book.autoContent.get(key) ?? book.autoStyles.get(key) ?? book.named.get(key);
  return book.autoStyles.get(key) ?? book.named.get(key);
}

interface Resolved {
  props: Props;
  list?: string;
  master?: string;
}
/** Parent chain with cycle and depth bounds; the family default is the base. */
function resolve(ctx: Ctx, family: string, name: string | undefined, withDefault = true): Resolved {
  const chain: StyleDef[] = [];
  const seen = new Set<string>();
  let current = name ? lookup(ctx, family, name) : undefined;
  while (current && chain.length < MAX_PARENT_DEPTH) {
    chain.push(current);
    const parent = current.parent;
    if (!parent || seen.has(parent)) break;
    seen.add(parent);
    current = ctx.book.named.get(styleKey(family, parent));
  }
  const props: Props = withDefault ? { ...ctx.book.defaults.get(family) } : {};
  const result: Resolved = { props };
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    Object.assign(props, chain[i].props);
    result.list = chain[i].list ?? result.list;
    result.master = chain[i].master ?? result.master;
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// CSS builders. Each maps validated ODF properties to declarations and registers a class.
// ---------------------------------------------------------------------------------------------

type Kind = "len" | "color" | "border" | readonly string[];
type Rule = readonly [attr: string, css: string, kind: Kind];

function emit(out: string[], props: Props, group: string, rules: readonly Rule[]): void {
  for (const [name, css, kind] of rules) {
    const raw = props[`${group}|${name}`];
    if (raw === undefined) continue;
    let value: string | undefined;
    if (kind === "len") value = cssLen(raw);
    else if (kind === "color") value = cssColor(raw);
    else if (kind === "border") value = cssBorder(raw);
    else value = kind.includes(raw.trim().toLowerCase()) ? raw.trim().toLowerCase() : undefined;
    if (value) out.push(`${css}:${value}`);
  }
}
const BOX_RULES: readonly Rule[] = [
  ["fo:margin-top", "margin-top", "len"],
  ["fo:margin-bottom", "margin-bottom", "len"],
  ["fo:margin-left", "margin-left", "len"],
  ["fo:margin-right", "margin-right", "len"],
  ["fo:padding-top", "padding-top", "len"],
  ["fo:padding-bottom", "padding-bottom", "len"],
  ["fo:padding-left", "padding-left", "len"],
  ["fo:padding-right", "padding-right", "len"],
  ["fo:background-color", "background-color", "color"],
  ["fo:border", "border", "border"],
  ["fo:border-top", "border-top", "border"],
  ["fo:border-bottom", "border-bottom", "border"],
  ["fo:border-left", "border-left", "border"],
  ["fo:border-right", "border-right", "border"],
];
const TEXT_RULES: readonly Rule[] = [
  ["fo:font-size", "font-size", "len"],
  ["fo:color", "color", "color"],
  ["fo:background-color", "background-color", "color"],
  ["fo:letter-spacing", "letter-spacing", "len"],
  ["fo:font-style", "font-style", ["normal", "italic", "oblique"]],
  [
    "fo:font-weight",
    "font-weight",
    ["normal", "bold", "100", "200", "300", "400", "500", "600", "700", "800", "900"],
  ],
  ["fo:text-transform", "text-transform", ["none", "uppercase", "lowercase", "capitalize"]],
  ["fo:font-variant", "font-variant", ["normal", "small-caps"]],
];
const PARA_RULES: readonly Rule[] = [
  ["fo:text-align", "text-align", ["start", "end", "left", "right", "center", "justify"]],
  ["fo:text-indent", "text-indent", "len"],
  ["fo:line-height", "line-height", "len"],
];
const NONE_STYLES = new Set(["none", ""]);

function fontCss(ctx: Ctx, props: Props, out: string[]): void {
  const named = props["text|style:font-name"];
  const raw = props["text|fo:font-family"];
  const stack =
    (named ? ctx.book.fonts.get(named) : undefined) ??
    (raw ? `'${safeFamily(raw.replace(/['"]/g, ""))}'` : undefined);
  if (stack && stack !== "''") out.push(`font-family:${stack}`);
}
function decorationCss(props: Props, out: string[]): void {
  const lines: string[] = [];
  const present = (key: string) => !NONE_STYLES.has((props[`text|${key}`] ?? "none").trim());
  if (present("style:text-underline-style")) lines.push("underline");
  if (present("style:text-line-through-style")) lines.push("line-through");
  if (present("style:text-overline-style")) lines.push("overline");
  if (lines.length) {
    out.push(`text-decoration:${lines.join(" ")}`);
    const color = cssColor(props["text|style:text-underline-color"]);
    if (color) out.push(`text-decoration-color:${color}`);
  } else if (props["text|style:text-underline-style"] === "none") out.push("text-decoration:none");
}
function positionCss(props: Props, out: string[]): void {
  const raw = props["text|style:text-position"]?.trim().split(/\s+/);
  if (!raw?.[0]) return;
  const head = raw[0];
  const offset = Number.parseFloat(head);
  let align: string | undefined;
  if (head.startsWith("super") || offset > 0) align = "super";
  else if (head.startsWith("sub") || offset < 0) align = "sub";
  if (!align) return;
  out.push(`vertical-align:${align}`);
  const size = Number.parseFloat(raw[1] ?? "");
  if (Number.isFinite(size) && size > 0 && size < 400) out.push(`font-size:${round(size)}%`);
}
function textDecls(ctx: Ctx, props: Props): string[] {
  const out: string[] = [];
  emit(out, props, "text", TEXT_RULES);
  fontCss(ctx, props, out);
  decorationCss(props, out);
  positionCss(props, out);
  if (props["text|text:display"] === "none") out.push("display:none");
  return out;
}
const WRITING_MODES: Record<string, string> = {
  "rl-tb": "direction:rtl",
  rl: "direction:rtl",
  "tb-rl": "writing-mode:vertical-rl",
  tb: "writing-mode:vertical-rl",
  "tb-lr": "writing-mode:vertical-lr",
};
function paraDecls(props: Props, inList: boolean): string[] {
  const out: string[] = [];
  emit(
    out,
    props,
    "para",
    BOX_RULES.filter((r) => !inList || r[0] !== "fo:margin-left"),
  );
  emit(
    out,
    props,
    "para",
    PARA_RULES.filter((r) => !inList || r[0] !== "fo:text-indent"),
  );
  const mode = WRITING_MODES[props["para|style:writing-mode"] ?? ""];
  if (mode) out.push(mode);
  return out;
}

function cls(ctx: Ctx, decls: readonly string[]): string {
  if (decls.length === 0) return "";
  const css = decls.join(";");
  const known = ctx.ruleIds.get(css);
  if (known) return known;
  const id = `o${ctx.ruleIds.size + 1}`;
  ctx.ruleIds.set(css, id);
  ctx.rules.push(`.odf .${id}{${css}}`);
  return id;
}
const classAttr = (...names: string[]) => {
  const joined = names.filter(Boolean).join(" ");
  return joined ? ` class="${joined}"` : "";
};

// ---------------------------------------------------------------------------------------------
// Images: only package members with a recognized raster or safe SVG signature become data URLs.
// ---------------------------------------------------------------------------------------------

const MAX_SVG_BYTES = 2 * 1024 * 1024;
const MAX_INLINE_IMAGE_CHARS = 12 * 1024 * 1024;
const UNSAFE_SVG =
  /<script|<foreignObject|<iframe|<!DOCTYPE|<!ENTITY|\son\w+\s*=|(?:xlink:)?href\s*=\s*["'](?!#|data:image\/)/i;

function hasUnsafePathChar(href: string): boolean {
  for (const ch of href) if (ch === "?" || ch === "\\" || ch.charCodeAt(0) < 32) return true;
  return false;
}
function packagePath(href: string): string | undefined {
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || /^[/\\#]/.test(href) || hasUnsafePathChar(href))
    return undefined;
  const parts = href.replace(/^\.\//, "").split("/");
  return parts.some((part) => part === ".." || part === "" || part === ".")
    ? undefined
    : parts.join("/");
}
function sniff(bytes: Uint8Array, path: string): string | undefined {
  const head = (n: number) => String.fromCharCode(...bytes.subarray(0, n));
  if (bytes[0] === 137 && head(4).slice(1) === "PNG") return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216) return "image/jpeg";
  if (head(3) === "GIF") return "image/gif";
  if (head(4) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP")
    return "image/webp";
  if (/\.svg$/i.test(path) && bytes.length <= MAX_SVG_BYTES) return "image/svg+xml";
  return undefined;
}
function imageUrl(ctx: Ctx, bytes: Uint8Array, name: string): string | undefined {
  const mime = sniff(bytes, name);
  if (!mime) {
    unsupported(ctx, `image-format:${name.split(".").at(-1)?.toLowerCase() ?? "unknown"}`);
    return undefined;
  }
  if (mime === "image/svg+xml") {
    if (UNSAFE_SVG.test(new TextDecoder().decode(bytes))) {
      unsupported(ctx, "image-unsafe-svg");
      return undefined;
    }
  } else {
    try {
      ctx.images.pixels += rasterPixels(bytes) ?? 0;
    } catch (error) {
      if (error instanceof OfficeReadError && error.code === "OFFICE_INVALID") {
        unsupported(ctx, "image-invalid");
        return undefined;
      }
      throw error;
    }
    if (ctx.images.pixels > LAYOUT_LIMITS.imagePixels) throw new OfficeReadError("OFFICE_LIMIT");
  }
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}
/** Resolve an `xlink:href` (or inline `office:binary-data`) to a data URL, within image budgets. */
function imageSource(ctx: Ctx, node: XmlNode): string | undefined {
  const inline = first(node, "office:binary-data");
  const href = attr(node, "xlink:href");
  let bytes: Uint8Array | undefined;
  let key = href ?? "";
  let name = href ?? "inline";
  if (inline) {
    const text = inline.children
      .map((c) => c.text)
      .join("")
      .replace(/\s+/g, "");
    if (text.length > MAX_INLINE_IMAGE_CHARS || !/^[a-z\d+/]*={0,2}$/i.test(text)) {
      unsupported(ctx, "image-inline");
      return undefined;
    }
    bytes = Uint8Array.from(Buffer.from(text, "base64"));
    // Full bounded content is the identity: equal envelopes do not establish equal pictures.
    key = `inline:${text}`;
    name = "inline.bin";
  } else {
    const path = href ? packagePath(href) : undefined;
    if (!path) {
      let kind = "image-missing";
      if (href) kind = /^[a-z][a-z\d+.-]*:/i.test(href) ? "image-external" : "image-path";
      unsupported(ctx, kind);
      return undefined;
    }
    bytes = ctx.files.get(path);
    if (!bytes) {
      unsupported(ctx, "image-missing");
      return undefined;
    }
    key = path;
    name = path;
  }
  // The sanitizer counts <img> elements, so every use of an image counts, not only distinct ones.
  if (ctx.images.count >= LAYOUT_LIMITS.images) {
    unsupported(ctx, "image-limit");
    return undefined;
  }
  const url = ctx.images.cache.has(key) ? ctx.images.cache.get(key) : imageUrl(ctx, bytes, name);
  ctx.images.cache.set(key, url);
  if (url) ctx.images.count += 1;
  return url;
}

// ---------------------------------------------------------------------------------------------
// Inline content.
// ---------------------------------------------------------------------------------------------

const SKIPPED_INLINE = new Set([
  "text:bookmark",
  "text:bookmark-start",
  "text:bookmark-end",
  "text:reference-mark",
  "text:reference-mark-start",
  "text:reference-mark-end",
  "text:index-mark",
  "text:alphabetical-index-mark",
  "text:alphabetical-index-mark-start",
  "text:alphabetical-index-mark-end",
  "text:toc-mark",
  "text:toc-mark-start",
  "text:toc-mark-end",
  "text:soft-page-break",
  "text:change",
  "text:change-start",
  "text:change-end",
  "text:annotation",
  "office:annotation",
  "office:annotation-end",
  "text:tracked-changes",
]);

function textContent(node: XmlNode): string {
  if (node.name === "#text") return node.text.replace(/[ \t\r\n]+/g, " ");
  return node.children.map(textContent).join("");
}
function spanClass(ctx: Ctx, name: string | undefined): string {
  return cls(ctx, textDecls(ctx, resolve(ctx, "text", name, false).props));
}
function wrap(tag: string, className: string, inner: string): string {
  return className || tag !== "span" ? `<${tag}${classAttr(className)}>${inner}</${tag}>` : inner;
}
function renderNote(ctx: Ctx, node: XmlNode): string {
  const cite = textContent(first(node, "text:note-citation") ?? node).trim();
  const body = first(node, "text:note-body");
  const blocks = renderBlocks(ctx, elements(body));
  appendFragment(
    ctx,
    ctx.notes,
    `<div class="odf-note"><sup>${esc(cite)}</sup><div class="odf-note-text">${blocks}</div></div>`,
  );
  return `<sup class="odf-note-ref">${esc(cite)}</sup>`;
}
function renderRuby(ctx: Ctx, node: XmlNode): string {
  const base = renderInline(ctx, first(node, "text:ruby-base")?.children ?? []);
  const text = textContent(first(node, "text:ruby-text") ?? node);
  return `<ruby>${base}<rt>${esc(text)}</rt></ruby>`;
}
const INLINE: Record<string, Renderer> = {
  "text:span": (ctx, node) =>
    wrap("span", spanClass(ctx, attr(node, "text:style-name")), renderInline(ctx, node.children)),
  "text:a": (ctx, node) =>
    `<span${classAttr("odf-link", spanClass(ctx, attr(node, "text:style-name")))}>${renderInline(ctx, node.children)}</span>`,
  "text:s": (_ctx, node) =>
    " ".repeat(Math.min(1000, Math.max(1, Number(attr(node, "text:c")) || 1))),
  "text:tab": () => '<span class="odf-tab"></span>',
  "text:line-break": () => "<br>",
  "text:note": renderNote,
  "text:ruby": renderRuby,
  "text:number": (_ctx, node) => `${esc(textContent(node))} `,
  "text:page-number": (ctx) => String(ctx.page.number),
  "text:page-count": (ctx) => String(ctx.page.count),
  "text:meta": (ctx, node) => renderInline(ctx, node.children),
};

function renderInline(ctx: Ctx, nodes: readonly XmlNode[]): string {
  const out: string[] = [];
  for (const node of nodes) {
    if (node.name === "#text") appendFragment(ctx, out, esc(node.text.replace(/[ \t\r\n]+/g, " ")));
    else if (SKIPPED_INLINE.has(node.name)) continue;
    else if (INLINE[node.name]) appendFragment(ctx, out, INLINE[node.name](ctx, node));
    else if (/^(?:draw|dr3d):/.test(node.name))
      appendFragment(ctx, out, renderShape(ctx, node, "inline"));
    else appendFragment(ctx, out, renderInline(ctx, node.children));
  }
  return joinFragments(ctx, out);
}

// ---------------------------------------------------------------------------------------------
// Blocks: paragraphs, headings, lists, sections, indexes.
// ---------------------------------------------------------------------------------------------

function paragraphClass(ctx: Ctx, name: string | undefined): string {
  const { props } = resolve(ctx, "paragraph", name);
  return cls(ctx, [...paraDecls(props, ctx.inList), ...textDecls(ctx, props)]);
}
function renderParagraph(ctx: Ctx, node: XmlNode): string {
  const inner = renderInline(ctx, node.children);
  return `<p${classAttr(paragraphClass(ctx, attr(node, "text:style-name")))}>${inner || "<br>"}</p>`;
}
function renderHeading(ctx: Ctx, node: XmlNode): string {
  const level = Math.min(6, Math.max(1, Number(attr(node, "text:outline-level")) || 1));
  const inner = renderInline(ctx, node.children);
  return `<h${level}${classAttr(paragraphClass(ctx, attr(node, "text:style-name")))}>${inner || "<br>"}</h${level}>`;
}
function renderSection(ctx: Ctx, node: XmlNode): string {
  const { props } = resolve(ctx, "section", attr(node, "text:style-name"), false);
  const decls: string[] = [];
  emit(decls, props, "section", BOX_RULES);
  const count = Number(props["section|columns:fo:column-count"]);
  if (Number.isInteger(count) && count > 1 && count <= 8) decls.push(`column-count:${count}`);
  const gap = cssLen(props["section|columns:fo:column-gap"]);
  if (gap && count > 1) decls.push(`column-gap:${gap}`);
  return `<div${classAttr(cls(ctx, decls))}>${renderBlocks(ctx, elements(node))}</div>`;
}
function renderIndex(ctx: Ctx, node: XmlNode): string {
  const body = first(node, "text:index-body") ?? node;
  return renderBlocks(ctx, elements(body));
}
function renderNumbered(ctx: Ctx, node: XmlNode): string {
  return renderBlocks(ctx, elements(node));
}

const BLOCKS: Record<string, Renderer> = {
  "text:p": renderParagraph,
  "text:h": renderHeading,
  "text:list": (ctx, node) => renderList(ctx, node),
  "text:numbered-paragraph": renderNumbered,
  "text:section": renderSection,
  "text:index-body": renderIndex,
  "text:index-title": renderIndex,
  "table:table": (ctx, node) => renderTable(ctx, node),
  "text:table-of-content": renderIndex,
  "text:illustration-index": renderIndex,
  "text:table-index": renderIndex,
  "text:object-index": renderIndex,
  "text:user-index": renderIndex,
  "text:alphabetical-index": renderIndex,
  "text:bibliography": renderIndex,
};
const IGNORED_BLOCKS = new Set([
  ...SKIPPED_INLINE,
  "text:sequence-decls",
  "text:variable-decls",
  "text:user-field-decls",
  "text:dde-connection-decls",
  "text:alphabetical-index-auto-mark-file",
  "office:forms",
  "table:content-validations",
  "table:calculation-settings",
  "text:index-title-template",
]);

function renderBlocks(ctx: Ctx, nodes: readonly XmlNode[]): string {
  const out: string[] = [];
  for (const node of nodes) {
    if (node.name === "#text" || IGNORED_BLOCKS.has(node.name)) continue;
    const render = BLOCKS[node.name];
    if (render) appendFragment(ctx, out, render(ctx, node));
    else if (/^(?:draw|dr3d):/.test(node.name))
      appendFragment(ctx, out, renderShape(ctx, node, "block"));
    else appendFragment(ctx, out, fallback(ctx, node.name));
  }
  return joinFragments(ctx, out);
}

// ----- Lists --------------------------------------------------------------------------------

const NUM_FORMATS: Record<string, string> = {
  "1": "decimal",
  a: "lower-alpha",
  A: "upper-alpha",
  i: "lower-roman",
  I: "upper-roman",
};
function levelNode(list: XmlNode | undefined, level: number): XmlNode | undefined {
  return list?.children.find(
    (c) => c.name.startsWith("text:list-level-style-") && Number(attr(c, "text:level")) === level,
  );
}
function levelIndent(node: XmlNode | undefined): number {
  const props = first(node, "style:list-level-properties");
  const alignment = first(props, "style:list-level-label-alignment");
  if (alignment) return lengthToPx(attr(alignment, "fo:margin-left")) ?? 0;
  return (
    (lengthToPx(attr(props, "text:space-before")) ?? 0) +
    (lengthToPx(attr(props, "text:min-label-width")) ?? 0)
  );
}
function markerContent(node: XmlNode | undefined): string {
  if (!node) return '"•\\a0"';
  if (node.name === "text:list-level-style-number") {
    const format = attr(node, "style:num-format") ?? "1";
    const type = NUM_FORMATS[format];
    const prefix = cssString(attr(node, "style:num-prefix") ?? "");
    const suffix = cssString(`${attr(node, "style:num-suffix") ?? ""} `);
    return type ? `${prefix} counter(list-item,${type}) ${suffix}` : '""';
  }
  const char = attr(node, "text:bullet-char") ?? "•";
  const code = char.codePointAt(0) ?? 0x2022;
  return cssString(`${code >= 0xe000 && code <= 0xf8ff ? "•" : char} `);
}
function listClass(ctx: Ctx, node: XmlNode | undefined, ordered: boolean, indent: number): string {
  const color = cssColor(attr(first(node, "style:text-properties"), "fo:color"));
  const id = cls(ctx, [
    `padding-left:${px(Math.max(0, indent))}`,
    "margin:0",
    "list-style-position:outside",
  ]);
  const marker = `content:${markerContent(node)}${color ? `;color:${color}` : ""}`;
  const key = `${ordered ? "ol" : "ul"}|${id}|${marker}`;
  const markerId = ctx.ruleIds.get(key) ?? `m${ctx.ruleIds.size + 1}`;
  if (!ctx.ruleIds.has(key)) {
    ctx.ruleIds.set(key, markerId);
    ctx.rules.push(`.odf .${markerId}>li::marker{${marker}}`);
  }
  return `${id} ${markerId}`;
}
function renderList(ctx: Ctx, node: XmlNode): string {
  const explicit = attr(node, "text:style-name");
  const styleName = explicit ?? ctx.listStack.at(-1) ?? "";
  const level = ctx.listLevel + 1;
  const style = ctx.book.lists.get(styleName);
  const levelDef = levelNode(style, level);
  const ordered = levelDef?.name === "text:list-level-style-number";
  const indent = levelIndent(levelDef);
  const relative = levelDef ? indent - ctx.listIndent : 0;
  let start = Number(attr(levelDef ?? node, "text:start-value")) || 1;
  const continued =
    attr(node, "text:continue-numbering") === "true" || Boolean(attr(node, "text:continue-list"));
  if (continued) start = (ctx.listCounters.get(styleName) ?? 0) + 1;
  const saved = { inList: ctx.inList, level: ctx.listLevel, indent: ctx.listIndent };
  ctx.inList = Boolean(levelDef);
  ctx.listLevel = level;
  ctx.listIndent = levelDef ? indent : ctx.listIndent;
  ctx.listStack.push(styleName);
  const items: string[] = [];
  for (const item of elements(node)) appendFragment(ctx, items, renderListItem(ctx, item));
  ctx.listStack.pop();
  Object.assign(ctx, { inList: saved.inList, listLevel: saved.level, listIndent: saved.indent });
  if (level === 1) ctx.listCounters.set(styleName, start - 1 + items.length);
  const tag = ordered ? "ol" : "ul";
  const startAttr = ordered && start !== 1 ? ` start="${start}"` : "";
  return `<${tag}${classAttr(listClass(ctx, levelDef, ordered, relative))}${startAttr}>${joinFragments(ctx, items)}</${tag}>`;
}
function renderListItem(ctx: Ctx, item: XmlNode): string {
  const inner = renderBlocks(ctx, elements(item));
  if (item.name === "text:list-header") return `<li style="list-style:none">${inner}</li>`;
  const value = Number(attr(item, "text:start-value"));
  return `<li${Number.isInteger(value) && value > 0 ? ` value="${value}"` : ""}>${inner}</li>`;
}

// ----- Tables -------------------------------------------------------------------------------

interface Column {
  width?: string;
  cellStyle?: string;
}
const MAX_COLUMNS = 1024;

function collect(
  node: XmlNode,
  names: readonly string[],
  containers: readonly string[],
): XmlNode[] {
  const out: XmlNode[] = [];
  for (const child of node.children) {
    if (names.includes(child.name)) out.push(child);
    else if (containers.includes(child.name)) out.push(...collect(child, names, containers));
  }
  return out;
}
function repeatCount(node: XmlNode, name: string): number {
  const value = attr(node, name);
  if (value === undefined) return 1;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n > OFFICE_LIMITS.tableCells)
    throw new OfficeReadError("OFFICE_LIMIT");
  return n > 1 ? n : 1;
}

interface TableCost {
  rows: number;
  cells: number;
  work: number;
  text: number;
}
const TABLE_WORK_LIMIT = OFFICE_LIMITS.nodes * 10;
const TABLE_COST_LIMITS: TableCost = {
  rows: OFFICE_LIMITS.tableCells,
  cells: OFFICE_LIMITS.tableCells,
  work: TABLE_WORK_LIMIT,
  text: LAYOUT_LIMITS.html,
};
/** Same whitespace collapse and escaping as renderInline, without constructing the escaped string. */
function escapedTextLength(text: string): number {
  let length = 0;
  let whitespace = false;
  for (const character of text) {
    if (character === " " || character === "\t" || character === "\r" || character === "\n") {
      if (!whitespace) length += 1;
      whitespace = true;
    } else {
      whitespace = false;
      length += ESCAPES[character]?.length ?? character.length;
    }
  }
  return length;
}
function addTableCost(total: TableCost, cost: TableCost, copies = 1): void {
  for (const key of ["rows", "cells", "work", "text"] as const) {
    const remaining = TABLE_COST_LIMITS[key] - total[key];
    if (cost[key] > Math.floor(remaining / copies)) throw new OfficeReadError("OFFICE_LIMIT");
    total[key] += cost[key] * copies;
  }
}
/** Plan the expanded subtree once before any repeated rendering, including nested tables. */
function tableCost(node: XmlNode): TableCost {
  const cost = { rows: 0, cells: 0, work: 1, text: 0 };
  if (node.name === "#text") {
    // Collapsed whitespace can have tiny output yet require substantial repeated scanning.
    cost.work += Math.ceil(node.text.length / 64);
    cost.text = escapedTextLength(node.text);
    return cost;
  }
  if (node.name === "office:binary-data") {
    // Inline decoding still scans input when an invalid image is cached or emits no URL.
    for (const child of node.children) cost.work += 1 + Math.ceil(child.text.length / 64);
    return cost;
  }
  if (IGNORED_BLOCKS.has(node.name)) return cost;
  if (node.name === "text:s") {
    cost.text = Math.min(1000, Math.max(1, Number(attr(node, "text:c")) || 1));
    return cost;
  }
  const row = node.name === "table:table-row";
  const cell = node.name === "table:table-cell" || node.name === "table:covered-table-cell";
  if (row) cost.rows = 1;
  if (cell) cost.cells = 1;
  for (const child of node.children) addTableCost(cost, tableCost(child));
  let copies = 1;
  if (row) copies = repeatCount(node, "table:number-rows-repeated");
  else if (cell) copies = repeatCount(node, "table:number-columns-repeated");
  const expanded = { rows: 0, cells: 0, work: row ? cost.work : 0, text: 0 };
  // Rows reuse the rendered prototype; cells render their subtree for each column style.
  addTableCost(expanded, { ...cost, work: row ? 1 : cost.work }, copies);
  return expanded;
}
function reserveTable(ctx: Ctx, table: XmlNode): void {
  // Nested tables are already included in the enclosing plan; do not charge them twice.
  if (ctx.tablePlan.depth === 0) addTableCost(ctx.tablePlan, tableCost(table));
}
function readColumns(ctx: Ctx, table: XmlNode): Column[] {
  const columns: Column[] = [];
  const nodes = collect(
    table,
    ["table:table-column"],
    ["table:table-columns", "table:table-header-columns", "table:table-column-group"],
  );
  for (const node of nodes) {
    const props = resolve(ctx, "table-column", attr(node, "table:style-name"), false).props;
    const column = {
      width: cssLen(props["col|style:column-width"]),
      cellStyle: attr(node, "table:default-cell-style-name"),
    };
    const count = repeatCount(node, "table:number-columns-repeated");
    if (columns.length + count > MAX_COLUMNS) throw new OfficeReadError("OFFICE_LIMIT");
    for (let i = 0; i < count; i += 1) columns.push(column);
  }
  return columns;
}
function cellCss(ctx: Ctx, name: string | undefined): string {
  const props = resolve(ctx, "table-cell", name, false).props;
  const decls: string[] = [];
  emit(decls, props, "cell", BOX_RULES);
  emit(decls, props, "cell", [
    ["style:vertical-align", "vertical-align", ["top", "middle", "bottom"]],
  ]);
  return cls(ctx, decls);
}
function renderCell(ctx: Ctx, node: XmlNode, column: Column | undefined): string {
  const colspan = repeatCount(node, "table:number-columns-spanned");
  const rowspan = repeatCount(node, "table:number-rows-spanned");
  const name = attr(node, "table:style-name") ?? column?.cellStyle;
  const span = `${colspan > 1 ? ` colspan="${Math.min(colspan, MAX_COLUMNS)}"` : ""}${rowspan > 1 ? ` rowspan="${Math.min(rowspan, 1000)}"` : ""}`;
  return `<td${classAttr(cellCss(ctx, name))}${span}>${renderBlocks(ctx, elements(node))}</td>`;
}
function renderRow(ctx: Ctx, row: XmlNode, columns: readonly Column[]): string {
  const props = resolve(ctx, "table-row", attr(row, "table:style-name"), false).props;
  const decls: string[] = [];
  const height = cssLen(props["row|style:row-height"] ?? props["row|style:min-row-height"]);
  if (height) decls.push(`height:${height}`);
  emit(decls, props, "row", [["fo:background-color", "background-color", "color"]]);
  const cells: string[] = [];
  let index = 0;
  for (const cell of row.children) {
    if (cell.name !== "table:table-cell" && cell.name !== "table:covered-table-cell") continue;
    const count = repeatCount(cell, "table:number-columns-repeated");
    ctx.cells += count;
    if (ctx.cells > OFFICE_LIMITS.tableCells) throw new OfficeReadError("OFFICE_LIMIT");
    for (let i = 0; i < count; i += 1) {
      if (cell.name === "table:table-cell")
        appendFragment(ctx, cells, renderCell(ctx, cell, columns[index]));
      index += 1;
    }
  }
  return `<tr${classAttr(cls(ctx, decls))}>${joinFragments(ctx, cells)}</tr>`;
}
function renderRows(ctx: Ctx, rows: readonly XmlNode[], columns: readonly Column[]): string {
  const out: string[] = [];
  for (const row of rows) {
    const count = repeatCount(row, "table:number-rows-repeated");
    const before = ctx.cells;
    const html = renderRow(ctx, row, columns);
    const rowCells = ctx.cells - before;
    // Reserve the exact expanded row size before appending even its first copy.
    const remaining = LAYOUT_LIMITS.html - (ctx.fragmentLengths.get(out) ?? 0);
    if (html.length > Math.floor(remaining / count)) throw new OfficeReadError("OFFICE_LIMIT");
    checkFragmentBudget(ctx, html.length * count);
    appendFragment(ctx, out, html);
    for (let i = 1; i < count; i += 1) {
      ctx.cells += rowCells;
      if (ctx.cells > OFFICE_LIMITS.tableCells) throw new OfficeReadError("OFFICE_LIMIT");
      appendFragment(ctx, out, html);
    }
  }
  return joinFragments(ctx, out);
}
const ROW_CONTAINERS = ["table:table-rows", "table:table-row-group"] as const;
function tableCss(ctx: Ctx, table: XmlNode, columns: readonly Column[]): string {
  const props = resolve(ctx, "table", attr(table, "table:style-name"), false).props;
  const decls = ["border-collapse:collapse"];
  emit(decls, props, "table", BOX_RULES.slice(0, 4));
  emit(decls, props, "table", [["fo:background-color", "background-color", "color"]]);
  const width = cssLen(props["table|style:width"]);
  const total = columns.reduce((sum, c) => sum + (lengthToPx(c.width) ?? 0), 0);
  if (width) decls.push(`width:${width}`);
  else if (total > 0 && columns.every((c) => c.width)) decls.push(`width:${px(total)}`);
  if (width || columns.every((c) => c.width)) decls.push("table-layout:fixed");
  const align = props["table|table:align"];
  if (align === "center") decls.push("margin-left:auto", "margin-right:auto");
  else if (align === "right") decls.push("margin-left:auto");
  return cls(ctx, decls);
}
function renderTable(ctx: Ctx, table: XmlNode): string {
  reserveTable(ctx, table);
  ctx.tablePlan.depth += 1;
  try {
    const columns = readColumns(ctx, table);
    const headRows = kids(table, "table:table-header-rows").flatMap((h) =>
      collect(h, ["table:table-row"], ROW_CONTAINERS),
    );
    const bodyRows = collect(table, ["table:table-row"], ROW_CONTAINERS);
    const colgroup = columns.length
      ? `<colgroup>${columns.map((c) => `<col${c.width ? ` style="width:${c.width}"` : ""}>`).join("")}</colgroup>`
      : "";
    const head = headRows.length ? `<thead>${renderRows(ctx, headRows, columns)}</thead>` : "";
    return `<table${classAttr(tableCss(ctx, table, columns))}>${colgroup}${head}<tbody>${renderRows(ctx, bodyRows, columns)}</tbody></table>`;
  } finally {
    ctx.tablePlan.depth -= 1;
  }
}

// ---------------------------------------------------------------------------------------------
// Drawing: frames, images and positioned shapes.
// ---------------------------------------------------------------------------------------------

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const len0 = (value: string | undefined) => lengthToPx(value) ?? 0;
function boxOf(node: XmlNode): Box {
  return {
    x: len0(attr(node, "svg:x")),
    y: len0(attr(node, "svg:y")),
    w: len0(attr(node, "svg:width")),
    h: len0(attr(node, "svg:height")),
  };
}

const TRANSFORM = /(\w+)\s*\(([^)]*)\)/g;
type TransformBuilder = (numbers: number[], lengths: (number | undefined)[]) => string | undefined;
const finite = (values: number[]) => values.every((n) => Number.isFinite(n));
const angleTransform =
  (fn: string): TransformBuilder =>
  (n) =>
    n.length === 1 && finite(n) ? `${fn}(${round(n[0])}rad)` : undefined;
const TRANSFORMS: Record<string, TransformBuilder> = {
  rotate: angleTransform("rotate"),
  skewX: angleTransform("skewX"),
  skewY: angleTransform("skewY"),
  scale: (n) =>
    n.length >= 1 && n.length <= 2 && finite(n)
      ? `scale(${round(n[0])},${round(n[1] ?? n[0])})`
      : undefined,
  translate: (_n, l) =>
    l.length >= 1 && l.length <= 2 && l.every((v) => v !== undefined)
      ? `translate(${px(l[0] ?? 0)},${px(l[1] ?? 0)})`
      : undefined,
  matrix: (n, l) =>
    n.length === 6 && finite(n.slice(0, 4)) && l[4] !== undefined && l[5] !== undefined
      ? `matrix(${n.slice(0, 4).map(round).join(",")},${px(l[4])},${px(l[5])})`
      : undefined,
};
function transformFunction(name: string, args: string[]): string | undefined {
  const build = TRANSFORMS[name];
  return build
    ? build(
        args.map(Number),
        args.map((a) => lengthToPx(a)),
      )
    : undefined;
}
function parseTransform(ctx: Ctx, value: string | undefined): string | undefined {
  if (!value) return undefined;
  const parts: string[] = [];
  for (const match of value.matchAll(TRANSFORM)) {
    const css = transformFunction(
      match[1],
      match[2]
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean),
    );
    if (!css || parts.length >= 8) {
      unsupported(ctx, "transform");
      return undefined;
    }
    parts.push(css);
  }
  return parts.length ? parts.join(" ") : undefined;
}

interface Paint {
  background?: string[];
  svg: string;
  defs: string;
}
function readGradient(ctx: Ctx, name: string | undefined): XmlNode | undefined {
  return name ? ctx.book.defs.get(`draw:gradient\u0000${name}`) : undefined;
}
function angleDegrees(value: string | undefined): number {
  const m = value ? /^(-?\d+(?:\.\d+)?)(deg|grad|rad|°)?$/.exec(value.trim()) : null;
  if (!m) return 0;
  const n = Number(m[1]);
  if (m[2] === "rad") return (n * 180) / Math.PI;
  if (m[2] === "grad") return n * 0.9;
  return m[2] ? n : n / 10;
}
function gradientColors(gradient: XmlNode): { start: string; end: string } | undefined {
  const start = cssColor(attr(gradient, "draw:start-color"));
  const end = cssColor(attr(gradient, "draw:end-color"));
  return start && end ? { start, end } : undefined;
}
function gradientPaint(ctx: Ctx, gradient: XmlNode): Paint | undefined {
  const colors = gradientColors(gradient);
  if (!colors) return undefined;
  const style = attr(gradient, "draw:style") ?? "linear";
  const angle = angleDegrees(attr(gradient, "draw:angle"));
  const id = `odfg${(ctx.gradients += 1)}`;
  const radial =
    style === "radial" || style === "ellipsoid" || style === "square" || style === "rectangular";
  const css = radial
    ? `radial-gradient(circle,${colors.end},${colors.start})`
    : `linear-gradient(${round(180 - angle)}deg,${style === "axial" ? `${colors.start},${colors.end},${colors.start}` : `${colors.start},${colors.end}`})`;
  if (style !== "linear" && style !== "axial" && style !== "radial")
    unsupported(ctx, `gradient:${style}`);
  const stops = radial
    ? `<stop offset="0" stop-color="${colors.end}"/><stop offset="1" stop-color="${colors.start}"/>`
    : `<stop offset="0" stop-color="${colors.start}"/><stop offset="1" stop-color="${colors.end}"/>`;
  const defs = radial
    ? `<radialGradient id="${id}">${stops}</radialGradient>`
    : `<linearGradient id="${id}" gradientTransform="rotate(${round(90 - angle)} .5 .5)">${stops}</linearGradient>`;
  return { background: [`background-image:${css}`], svg: `url(#${id})`, defs };
}
function bitmapPaint(ctx: Ctx, p: Props): Paint {
  const name = p["gfx|draw:fill-image-name"];
  const def = name ? ctx.book.defs.get(`draw:fill-image\u0000${name}`) : undefined;
  const url = def ? imageSource(ctx, def) : undefined;
  if (!url || url.startsWith("data:image/svg")) {
    unsupported(ctx, "bitmap-fill");
    return { svg: "none", defs: "" };
  }
  const repeat = p["gfx|style:repeat"] ?? "stretch";
  const bg = [`background-image:url(${url})`];
  if (repeat === "stretch") bg.push("background-size:100% 100%", "background-repeat:no-repeat");
  else if (repeat === "no-repeat") bg.push("background-repeat:no-repeat");
  return { background: bg, svg: "none", defs: "" };
}
function paintOf(ctx: Ctx, p: Props): Paint {
  const fill = p["gfx|draw:fill"] ?? "none";
  if (fill === "solid") {
    const color = cssColor(p["gfx|draw:fill-color"]) ?? "#729fcf";
    const alpha = percent(p["gfx|draw:opacity"]) ?? 1;
    const value = color !== "transparent" && alpha < 1 ? rgba(color, alpha) : color;
    return { background: [`background-color:${value}`], svg: value, defs: "" };
  }
  if (fill === "gradient") {
    const gradient = readGradient(ctx, p["gfx|draw:fill-gradient-name"]);
    const paint = gradient ? gradientPaint(ctx, gradient) : undefined;
    if (paint) return paint;
    unsupported(ctx, "gradient-missing");
  } else if (fill === "bitmap") return bitmapPaint(ctx, p);
  else if (fill === "hatch") unsupported(ctx, "hatch-fill");
  return { svg: "none", defs: "" };
}

interface Stroke {
  width: number;
  color: string;
  dash?: string;
  border?: string;
  svg: string;
}
function dashPattern(ctx: Ctx, name: string | undefined, width: number): string | undefined {
  const def = name ? ctx.book.defs.get(`draw:stroke-dash\u0000${name}`) : undefined;
  if (!def) return undefined;
  const dot = lengthToPx(attr(def, "draw:dots1-length"), width) ?? width * 2;
  const gap = lengthToPx(attr(def, "draw:distance"), width) ?? width * 2;
  return `${round(Math.max(1, dot))} ${round(Math.max(1, gap))}`;
}
function strokeOf(ctx: Ctx, p: Props): Stroke | undefined {
  const mode = p["gfx|draw:stroke"] ?? "none";
  if (mode === "none") return undefined;
  const width = Math.max(1, lengthToPx(p["gfx|svg:stroke-width"]) ?? 0);
  const color = cssColor(p["gfx|svg:stroke-color"]) ?? "#000000";
  const alpha = percent(p["gfx|svg:stroke-opacity"]) ?? 1;
  const value = alpha < 1 && color !== "transparent" ? rgba(color, alpha) : color;
  const dash = mode === "dash" ? dashPattern(ctx, p["gfx|draw:stroke-dash"], width) : undefined;
  if (p["gfx|draw:marker-start"] || p["gfx|draw:marker-end"]) unsupported(ctx, "line-marker");
  const join = ["round", "bevel", "miter"].includes(p["gfx|draw:stroke-linejoin"] ?? "")
    ? p["gfx|draw:stroke-linejoin"]
    : "round";
  const cap = ["butt", "round", "square"].includes(p["gfx|svg:stroke-linecap"] ?? "")
    ? p["gfx|svg:stroke-linecap"]
    : "butt";
  const svg = `stroke="${value}" stroke-width="${round(width)}" stroke-linejoin="${join}" stroke-linecap="${cap}"${dash ? ` stroke-dasharray="${dash}"` : ""}`;
  return {
    width,
    color: value,
    dash,
    border: `${px(width)} ${mode === "dash" ? "dashed" : "solid"} ${value}`,
    svg,
  };
}
function shadowCss(p: Props, filter: boolean): string | undefined {
  if (p["gfx|draw:shadow"] !== "visible") return undefined;
  const dx = lengthToPx(p["gfx|draw:shadow-offset-x"]) ?? 4;
  const dy = lengthToPx(p["gfx|draw:shadow-offset-y"]) ?? 4;
  const color = cssColor(p["gfx|draw:shadow-color"]) ?? "#808080";
  const value = rgba(
    color === "transparent" ? "#808080" : color,
    percent(p["gfx|draw:shadow-opacity"]) ?? 0.6,
  );
  return filter
    ? `filter:drop-shadow(${px(dx)} ${px(dy)} 0 ${value})`
    : `box-shadow:${px(dx)} ${px(dy)} 0 ${value}`;
}
function shapeProps(ctx: Ctx, node: XmlNode): Props {
  const presentation = resolve(ctx, "presentation", attr(node, "presentation:style-name")).props;
  const graphic = resolve(ctx, "graphic", attr(node, "draw:style-name")).props;
  return { ...presentation, ...graphic };
}

const VERTICAL_ALIGN: Record<string, string> = { middle: "middle", top: "top", bottom: "bottom" };
const FLOAT_WRAPS = new Set(["left", "right", "parallel", "dynamic", "biggest"]);
function placement(mode: ShapeMode, anchor: string | undefined): "absolute" | "inline" | "flow" {
  if (mode === "abs" || anchor === "page") return "absolute";
  return anchor === "as-char" || mode === "inline" ? "inline" : "flow";
}
function flowStyle(box: Box, props: Props): string {
  const horizontal = props["gfx|style:horizontal-pos"];
  const dimension = `width:${px(box.w)};height:${px(box.h)}`;
  if (FLOAT_WRAPS.has(props["gfx|style:wrap"] ?? "") && horizontal !== "center")
    return `${dimension};float:${horizontal === "right" ? "right" : "left"};position:relative`;
  const side: Record<string, string> = {
    center: "margin-left:auto;margin-right:auto",
    right: "margin-left:auto",
  };
  return `${dimension};display:block;position:relative;${side[horizontal ?? ""] ?? `margin-left:${px(box.x)}`}`;
}
function anchoredStyle(
  ctx: Ctx,
  node: XmlNode,
  mode: ShapeMode,
  box: Box,
  transform: string | undefined,
): string {
  const t = transform ? `;transform:${transform};transform-origin:0 0` : "";
  const dimension = `width:${px(box.w)};height:${px(box.h)}`;
  const kind = placement(mode, attr(node, "text:anchor-type"));
  if (kind === "absolute")
    return `position:absolute;left:${px(box.x)};top:${px(box.y)};${dimension}${t}`;
  const props = resolve(ctx, "graphic", attr(node, "draw:style-name")).props;
  if (kind === "inline") {
    const vertical = VERTICAL_ALIGN[props["gfx|style:vertical-pos"] ?? ""] ?? "baseline";
    return `${dimension};display:inline-block;position:relative;vertical-align:${vertical}${t}`;
  }
  return `${flowStyle(box, props)}${t}`;
}
type ShapeMode = "abs" | "inline" | "block";

const TEXT_ALIGN_FLEX: Record<string, string> = {
  top: "flex-start",
  middle: "center",
  bottom: "flex-end",
  justify: "space-between",
};
function shapeBoxDecls(
  ctx: Ctx,
  p: Props,
  paint: Paint,
  stroke: Stroke | undefined,
  ellipse: boolean,
): string[] {
  const out = ["box-sizing:border-box", "overflow:visible"];
  if (paint.background) out.push(...paint.background);
  if (stroke) out.push(`border:${stroke.border}`);
  if (ellipse) out.push("border-radius:50%");
  emit(out, p, "gfx", [
    ["fo:padding-top", "padding-top", "len"],
    ["fo:padding-bottom", "padding-bottom", "len"],
    ["fo:padding-left", "padding-left", "len"],
    ["fo:padding-right", "padding-right", "len"],
  ]);
  const shadow = shadowCss(p, false);
  if (shadow) out.push(shadow);
  const vertical = TEXT_ALIGN_FLEX[p["gfx|draw:textarea-vertical-align"] ?? "top"];
  out.push("display:flex", "flex-direction:column", `justify-content:${vertical ?? "flex-start"}`);
  const horizontal = p["gfx|draw:textarea-horizontal-align"];
  if (horizontal && ["left", "center", "right", "justify"].includes(horizontal))
    out.push(`text-align:${horizontal}`);
  void ctx;
  return out;
}

function shapeText(ctx: Ctx, node: XmlNode): string {
  const blocks = node.children.filter((c) => /^(?:text:(?:p|h|list)|table:table)$/.test(c.name));
  return renderBlocks(ctx, blocks);
}
function htmlShape(
  ctx: Ctx,
  node: XmlNode,
  mode: ShapeMode,
  options: { ellipse?: boolean; inner?: string } = {},
): string {
  const p = shapeProps(ctx, node);
  const paint = paintOf(ctx, p);
  const stroke = strokeOf(ctx, p);
  const box = boxOf(node);
  const transform = parseTransform(ctx, attr(node, "draw:transform"));
  const style = anchoredStyle(ctx, node, mode, box, transform);
  const className = cls(ctx, shapeBoxDecls(ctx, p, paint, stroke, Boolean(options.ellipse)));
  return `<div${classAttr("odf-shape", className)} style="${style}">${options.inner ?? shapeText(ctx, node)}</div>`;
}

function frameImage(ctx: Ctx, frame: XmlNode, image: XmlNode, props: Props): string {
  const url = imageSource(ctx, image);
  if (!url) return fallbackMarker("image"); // imageSource already counted the reason
  const titleNode = first(frame, "svg:title") ?? first(frame, "svg:desc");
  const alt = titleNode ? textContent(titleNode).trim() : "";
  const filters: string[] = [];
  if (props["gfx|draw:color-mode"] === "greyscale" || props["gfx|draw:color-mode"] === "mono")
    filters.push("filter:grayscale(1)");
  if (props["gfx|style:mirror"]?.includes("horizontal")) filters.push("transform:scaleX(-1)");
  const opacity = percent(props["gfx|draw:image-opacity"]);
  if (opacity !== undefined) filters.push(`opacity:${round(opacity)}`);
  if (
    props["gfx|fo:clip"] &&
    props["gfx|fo:clip"] !== "rect(0cm, 0cm, 0cm, 0cm)" &&
    props["gfx|fo:clip"] !== "auto"
  )
    unsupported(ctx, "image-crop");
  return `<img${classAttr("odf-image", cls(ctx, ["width:100%", "height:100%", "display:block", ...filters]))} alt="${esc(alt)}" src="${url}">`;
}
const FRAME_CONTENT = new Set([
  "draw:text-box",
  "draw:image",
  "draw:object",
  "draw:object-ole",
  "draw:plugin",
  "draw:floating-frame",
  "draw:applet",
  "table:table",
]);
function frameInner(ctx: Ctx, frame: XmlNode, props: Props): string {
  const content = frame.children.find((c) => FRAME_CONTENT.has(c.name));
  if (!content) return "";
  if (content.name === "draw:text-box") return shapeText(ctx, content);
  if (content.name === "draw:image") return frameImage(ctx, frame, content, props);
  if (content.name === "table:table") return renderTable(ctx, content);
  const preview = frame.children.find((c) => c.name === "draw:image");
  const kind = content.name === "draw:object" ? "object" : content.name.replace("draw:", "");
  if (preview) {
    unsupported(ctx, `${kind}-preview`);
    return `<span data-odf-fallback="${kind}-preview" style="display:block;width:100%;height:100%">${frameImage(ctx, frame, preview, props)}</span>`;
  }
  return fallback(
    ctx,
    kind,
    ' style="display:block;width:100%;height:100%;border:1px dashed #999"',
  );
}
function renderFrame(ctx: Ctx, node: XmlNode, mode: ShapeMode): string {
  const p = shapeProps(ctx, node);
  const hasImage =
    node.children.some((c) => c.name === "draw:image") &&
    !node.children.some((c) => c.name === "draw:text-box");
  if (hasImage) {
    const box = boxOf(node);
    const style = anchoredStyle(
      ctx,
      node,
      mode,
      box,
      parseTransform(ctx, attr(node, "draw:transform")),
    );
    return `<div${classAttr("odf-frame")} style="${style}">${frameInner(ctx, node, p)}</div>`;
  }
  return htmlShape(ctx, node, mode, { inner: frameInner(ctx, node, p) });
}

// ----- Vector shapes ------------------------------------------------------------------------

const PATH_CHARS = /^[MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]*$/;
const MAX_PATH = 100_000;
const VIEWBOX = /^-?[\d.]+(?:[\s,]+-?[\d.]+){3}$/;
const safeViewBox = (value: string | undefined, fallbackBox: Box) =>
  value && VIEWBOX.test(value.trim())
    ? value.trim()
    : `0 0 ${round(fallbackBox.w)} ${round(fallbackBox.h)}`;
function svgShape(
  ctx: Ctx,
  node: XmlNode,
  mode: ShapeMode,
  box: Box,
  viewBox: string,
  shape: string,
  defs: string,
  p: Props,
  transformed = true,
): string {
  const transform = transformed ? parseTransform(ctx, attr(node, "draw:transform")) : undefined;
  const style = anchoredStyle(ctx, node, mode, box, transform);
  const shadow = shadowCss(p, true);
  const size = `width="${round(box.w)}" height="${round(box.h)}"`;
  const text = shapeText(ctx, node);
  const svg = `<svg ${size} viewBox="${viewBox}" preserveAspectRatio="none" style="position:absolute;left:0;top:0;overflow:visible${shadow ? `;${shadow}` : ""}">${defs ? `<defs>${defs}</defs>` : ""}${shape}</svg>`;
  const overlay = text
    ? `<div class="odf-shape-text ${cls(ctx, shapeBoxDecls(ctx, p, { svg: "none", defs: "" }, undefined, false))}" style="position:absolute;left:0;top:0;width:100%;height:100%">${text}</div>`
    : "";
  return `<div class="odf-shape" style="${style}">${svg}${overlay}</div>`;
}
function vectorAttrs(
  ctx: Ctx,
  p: Props,
  closed: boolean,
): { fill: string; stroke: string; defs: string } {
  const paint = closed ? paintOf(ctx, p) : { svg: "none", defs: "" };
  const stroke = strokeOf(ctx, p);
  return {
    fill: paint.svg,
    stroke: stroke ? stroke.svg : 'stroke="none"',
    defs: paint.defs,
  };
}
function renderPolygon(ctx: Ctx, node: XmlNode, mode: ShapeMode, closed: boolean): string {
  const points = attr(node, "draw:points") ?? "";
  if (!/^[\d\s,.+-]*$/.test(points) || points.length > MAX_PATH) return fallback(ctx, node.name);
  const box = boxOf(node);
  const p = shapeProps(ctx, node);
  const { fill, stroke, defs } = vectorAttrs(ctx, p, closed);
  const tag = closed ? "polygon" : "polyline";
  const view = safeViewBox(attr(node, "svg:viewBox"), box);
  return svgShape(
    ctx,
    node,
    mode,
    box,
    view,
    `<${tag} points="${esc(points)}" fill="${fill}" ${stroke}/>`,
    defs,
    p,
  );
}
function renderPath(ctx: Ctx, node: XmlNode, mode: ShapeMode): string {
  const d = attr(node, "svg:d") ?? "";
  if (!PATH_CHARS.test(d) || d.length > MAX_PATH) return fallback(ctx, "draw:path");
  const box = boxOf(node);
  const p = shapeProps(ctx, node);
  const { fill, stroke, defs } = vectorAttrs(ctx, p, true);
  const view = safeViewBox(attr(node, "svg:viewBox"), box);
  return svgShape(
    ctx,
    node,
    mode,
    box,
    view,
    `<path d="${esc(d)}" fill="${fill}" fill-rule="evenodd" ${stroke}/>`,
    defs,
    p,
  );
}
function lineEnds(node: XmlNode): { x1: number; y1: number; x2: number; y2: number } {
  return {
    x1: len0(attr(node, "svg:x1")),
    y1: len0(attr(node, "svg:y1")),
    x2: len0(attr(node, "svg:x2")),
    y2: len0(attr(node, "svg:y2")),
  };
}
function renderLine(ctx: Ctx, node: XmlNode, mode: ShapeMode, connector: boolean): string {
  const e = lineEnds(node);
  const p = shapeProps(ctx, node);
  const left = Math.min(e.x1, e.x2);
  const top = Math.min(e.y1, e.y2);
  const box = { x: left, y: top, w: Math.abs(e.x2 - e.x1), h: Math.abs(e.y2 - e.y1) };
  const { stroke } = vectorAttrs(ctx, p, false);
  const route = attr(node, "draw:type") ?? "standard";
  if (connector && route !== "line") unsupported(ctx, "connector-routing");
  const points = `${round(e.x1 - left)},${round(e.y1 - top)} ${round(e.x2 - left)},${round(e.y2 - top)}`;
  const body = `<polyline points="${points}" fill="none" ${stroke}/>`;
  const sized = { ...box, w: Math.max(box.w, 1), h: Math.max(box.h, 1) };
  return svgShape(
    ctx,
    node,
    mode,
    sized,
    `0 0 ${round(sized.w)} ${round(sized.h)}`,
    body,
    "",
    p,
    false,
  );
}

/** Convert a numeric-only enhanced path (M L C Q Z N X Y and full-ellipse U/T) to SVG path data. */
export function enhancedPathToSvg(path: string): string | undefined {
  const tokens = path.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let i = 0;
  let x = 0;
  let y = 0;
  const num = (count: number): number[] | undefined => {
    const values = tokens.slice(i, i + count).map(Number);
    if (values.length !== count || values.some((n) => !Number.isFinite(n))) return undefined;
    i += count;
    return values;
  };
  let command = "";
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) command = tokens[i++];
    else if (!command) return undefined;
    if (command === "N" || command === "F" || command === "S") continue;
    if (command === "Z") {
      out.push("Z");
      continue;
    }
    const step = pathStep(command, num, x, y);
    if (!step) return undefined;
    out.push(step.d);
    ({ x, y } = step);
  }
  return out.join(" ");
}
interface Step {
  d: string;
  x: number;
  y: number;
}
function arcSweep(command: string, dx: number, dy: number): number {
  const turn = Math.sign(dx) * Math.sign(dy);
  if (command === "X") return turn > 0 ? 1 : 0;
  return turn < 0 ? 1 : 0;
}
function pathStep(
  command: string,
  num: (n: number) => number[] | undefined,
  x: number,
  y: number,
): Step | undefined {
  if (command === "M" || command === "L") {
    const v = num(2);
    return v ? { d: `${command} ${v[0]} ${v[1]}`, x: v[0], y: v[1] } : undefined;
  }
  if (command === "C") {
    const v = num(6);
    return v ? { d: `C ${v.join(" ")}`, x: v[4], y: v[5] } : undefined;
  }
  if (command === "Q") {
    const v = num(4);
    return v ? { d: `Q ${v.join(" ")}`, x: v[2], y: v[3] } : undefined;
  }
  if (command === "X" || command === "Y") {
    const v = num(2);
    if (!v) return undefined;
    const dx = v[0] - x;
    const dy = v[1] - y;
    return {
      d: `A ${Math.abs(dx)} ${Math.abs(dy)} 0 0 ${arcSweep(command, dx, dy)} ${v[0]} ${v[1]}`,
      x: v[0],
      y: v[1],
    };
  }
  if (command === "U" || command === "T") {
    const v = num(6);
    if (!v || Math.abs(v[5] - v[4]) !== 360) return undefined;
    const [cx, cy, rx, ry] = v;
    return {
      d: `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy}`,
      x: cx - rx,
      y: cy,
    };
  }
  return undefined;
}
const PRESET_PATHS: Record<string, string> = {
  rectangle: "M 0 0 L 21600 0 21600 21600 0 21600 Z",
  ellipse: "M 0 10800 A 10800 10800 0 1 0 21600 10800 A 10800 10800 0 1 0 0 10800 Z",
  diamond: "M 10800 0 L 21600 10800 10800 21600 0 10800 Z",
  "isosceles-triangle": "M 10800 0 L 21600 21600 0 21600 Z",
  "right-triangle": "M 0 0 L 21600 21600 0 21600 Z",
  "round-rectangle":
    "M 3600 0 L 18000 0 Q 21600 0 21600 3600 L 21600 18000 Q 21600 21600 18000 21600 L 3600 21600 Q 0 21600 0 18000 L 0 3600 Q 0 0 3600 0 Z",
};
function renderCustomShape(ctx: Ctx, node: XmlNode, mode: ShapeMode): string {
  const geometry = first(node, "draw:enhanced-geometry");
  const box = boxOf(node);
  const p = shapeProps(ctx, node);
  const view = safeViewBox(attr(geometry ?? node, "svg:viewBox"), {
    x: 0,
    y: 0,
    w: 21600,
    h: 21600,
  });
  const enhanced = attr(geometry ?? node, "draw:enhanced-path");
  let d = enhanced && !/[?$]/.test(enhanced) ? enhancedPathToSvg(enhanced) : undefined;
  if (!d) {
    d = PRESET_PATHS[attr(geometry ?? node, "draw:type") ?? ""];
    unsupported(ctx, d ? "custom-shape-approximated" : "custom-shape");
    d ??= PRESET_PATHS.rectangle;
  }
  const { fill, stroke, defs } = vectorAttrs(ctx, p, true);
  const shape = `<path d="${esc(d)}" fill="${fill}" fill-rule="evenodd" ${stroke}/>`;
  return svgShape(ctx, node, mode, box, view, shape, defs, p);
}
function renderGroup(ctx: Ctx, node: XmlNode, mode: ShapeMode): string {
  if (attr(node, "draw:transform")) unsupported(ctx, "group-transform");
  return node.children
    .filter((c) => c.name !== "#text")
    .map((c) => renderShape(ctx, c, mode))
    .join("");
}
const UNSUPPORTED_SHAPES = new Set([
  "draw:regular-polygon",
  "draw:measure",
  "draw:control",
  "draw:page-thumbnail",
  "dr3d:scene",
  "draw:contour-path",
  "draw:contour-polygon",
]);
const SHAPES: Record<string, (ctx: Ctx, node: XmlNode, mode: ShapeMode) => string> = {
  "draw:frame": renderFrame,
  "draw:rect": (ctx, node, mode) => htmlShape(ctx, node, mode),
  "draw:caption": (ctx, node, mode) => htmlShape(ctx, node, mode),
  "draw:text-box": (ctx, node, mode) => htmlShape(ctx, node, mode),
  "draw:ellipse": (ctx, node, mode) => htmlShape(ctx, node, mode, { ellipse: true }),
  "draw:circle": (ctx, node, mode) => htmlShape(ctx, node, mode, { ellipse: true }),
  "draw:line": (ctx, node, mode) => renderLine(ctx, node, mode, false),
  "draw:connector": (ctx, node, mode) => renderLine(ctx, node, mode, true),
  "draw:polygon": (ctx, node, mode) => renderPolygon(ctx, node, mode, true),
  "draw:polyline": (ctx, node, mode) => renderPolygon(ctx, node, mode, false),
  "draw:path": renderPath,
  "draw:custom-shape": renderCustomShape,
  "draw:g": renderGroup,
  "draw:a": renderGroup,
};
const NON_VISUAL_SHAPES = new Set([
  "draw:glue-point",
  "svg:title",
  "svg:desc",
  "draw:layer-set",
  "draw:layer",
  "office:event-listeners",
  "draw:param",
  "draw:equation",
]);

function renderShape(ctx: Ctx, node: XmlNode, mode: ShapeMode): string {
  if (NON_VISUAL_SHAPES.has(node.name) || node.name === "#text") return "";
  const render = SHAPES[node.name];
  if (render) return render(ctx, node, mode);
  if (UNSUPPORTED_SHAPES.has(node.name) || /^(?:draw|dr3d|chart):/.test(node.name))
    return fallback(ctx, node.name);
  return "";
}

// ---------------------------------------------------------------------------------------------
// Documents: ODT pages and ODP slides.
// ---------------------------------------------------------------------------------------------

const A4 = { width: 793.7, height: 1122.5 };
interface PageSpec {
  width: number;
  height: number;
  decls: string[];
  header?: XmlNode;
  footer?: XmlNode;
  headerCss: string[];
  footerCss: string[];
}
function pageSpec(ctx: Ctx, masterName: string | undefined): PageSpec {
  const master = masterName ? ctx.book.masters.get(masterName) : undefined;
  const layout = ctx.book.layouts.get(attr(master, "style:page-layout-name") ?? "") ?? {};
  const width = lengthToPx(layout["layout|fo:page-width"]) ?? A4.width;
  const height = lengthToPx(layout["layout|fo:page-height"]) ?? A4.height;
  const decls = [`width:${px(width)}`, `min-height:${px(height)}`];
  emit(decls, layout, "layout", [
    ["fo:margin-top", "padding-top", "len"],
    ["fo:margin-bottom", "padding-bottom", "len"],
    ["fo:margin-left", "padding-left", "len"],
    ["fo:margin-right", "padding-right", "len"],
    ["fo:background-color", "background-color", "color"],
  ]);
  const hf = (target: string) => {
    const out: string[] = [];
    const props: Props = {};
    for (const [k, v] of Object.entries(layout))
      if (k.startsWith(`${target}|`)) props[k.slice(target.length + 1)] = v;
    emit(out, props, "hf", [
      ["fo:min-height", "min-height", "len"],
      ["fo:margin-bottom", "margin-bottom", "len"],
      ["fo:margin-top", "margin-top", "len"],
      ["fo:background-color", "background-color", "color"],
    ]);
    return out;
  };
  return {
    width,
    height,
    decls,
    header: first(master, "style:header"),
    footer: first(master, "style:footer"),
    headerCss: hf("header"),
    footerCss: hf("footer"),
  };
}

interface PageGroup {
  master: string | undefined;
  blocks: XmlNode[];
}
function blockStyle(
  ctx: Ctx,
  node: XmlNode,
): Resolved & { breakBefore: boolean; breakAfter: boolean } {
  const family = node.name === "table:table" ? "table" : "paragraph";
  const resolved = resolve(
    ctx,
    family,
    attr(node, family === "table" ? "table:style-name" : "text:style-name"),
    false,
  );
  const group = family === "table" ? "table" : "para";
  return {
    ...resolved,
    breakBefore: /^(?:page|odd-page|even-page)$/.test(
      resolved.props[`${group}|fo:break-before`] ?? "",
    ),
    breakAfter: /^(?:page|odd-page|even-page)$/.test(
      resolved.props[`${group}|fo:break-after`] ?? "",
    ),
  };
}
/** Page groups follow explicit breaks and master-page changes; automatic pagination is not computed. */
function splitPages(ctx: Ctx, body: XmlNode): PageGroup[] {
  const initial = ctx.book.masters.has("Standard") ? "Standard" : ctx.book.firstMaster;
  const pages: PageGroup[] = [{ master: initial, blocks: [] }];
  let pendingBreak = false;
  for (const node of elements(body)) {
    const current = pages[pages.length - 1];
    if (!/^(?:text:p|text:h|table:table)$/.test(node.name)) {
      current.blocks.push(node);
      continue;
    }
    const style = blockStyle(ctx, node);
    const master = style.master && ctx.book.masters.has(style.master) ? style.master : undefined;
    const empty = current.blocks.length === 0;
    if (!empty && (pendingBreak || style.breakBefore || master)) {
      pages.push({ master: master ?? current.master, blocks: [node] });
    } else {
      if (master) current.master = master;
      current.blocks.push(node);
    }
    pendingBreak = style.breakAfter;
  }
  const last = pages[pages.length - 1];
  return pages.length > 1 && last.blocks.length === 0 ? pages.slice(0, -1) : pages;
}
function renderRegion(
  ctx: Ctx,
  tag: "header" | "footer",
  node: XmlNode | undefined,
  decls: string[],
): string {
  if (!node) return "";
  const saved = ctx.scope;
  ctx.scope = "styles";
  const html = renderBlocks(ctx, elements(node));
  ctx.scope = saved;
  return `<${tag}${classAttr("odf-region", cls(ctx, decls))}>${html}</${tag}>`;
}
function renderPageSection(
  ctx: Ctx,
  group: PageGroup,
  number: number,
  count: number,
): { html: string; width: number } {
  ctx.page = { number, count };
  ctx.notes = [];
  const spec = pageSpec(ctx, group.master);
  const content = renderBlocks(ctx, group.blocks);
  const notes = ctx.notes.length
    ? `<div class="odf-notes">${joinFragments(ctx, ctx.notes)}</div>`
    : "";
  const cssClass = cls(ctx, [
    ...spec.decls,
    "box-sizing:border-box",
    "position:relative",
    "display:flex",
    "flex-direction:column",
  ]);
  const html = `<section class="docx odf-page ${cssClass}" data-odf-flow="continuous">${renderRegion(ctx, "header", spec.header, spec.headerCss)}<div class="odf-body">${content}</div>${notes}${renderRegion(ctx, "footer", spec.footer, spec.footerCss)}</section>`;
  return { html, width: spec.width };
}
function renderText(ctx: Ctx, body: XmlNode): { html: string; width: number; pages: number } {
  const groups = splitPages(ctx, body);
  const rendered: string[] = [];
  let width = 0;
  for (const [index, group] of groups.entries()) {
    const page = renderPageSection(ctx, group, index + 1, groups.length);
    appendFragment(ctx, rendered, page.html);
    width = Math.max(width, page.width);
  }
  return {
    html: `<div class="odf-wrapper">${joinFragments(ctx, rendered)}</div>`,
    width: width + 32,
    pages: groups.length,
  };
}

const SLIDE_DEFAULT = { width: (28 * 96) / 2.54, height: (15.75 * 96) / 2.54 };
const PLACEHOLDER_CLASSES = new Set([
  "title",
  "outline",
  "subtitle",
  "text",
  "graphic",
  "object",
  "chart",
  "table",
  "orgchart",
  "page",
  "notes",
  "handout",
  "header",
  "footer",
  "date-time",
  "page-number",
]);
function slideBackground(
  ctx: Ctx,
  styleName: string | undefined,
  masterStyle: string | undefined,
): string[] {
  const own = resolve(ctx, "drawing-page", styleName, false).props;
  const inherited = resolve(ctx, "drawing-page", masterStyle, false).props;
  const props = own["page|draw:fill"] && own["page|draw:fill"] !== "none" ? own : inherited;
  if (props["page|presentation:background-visible"] === "false") return [];
  const mapped: Props = {};
  for (const [key, value] of Object.entries(props))
    if (key.startsWith("page|")) mapped[`gfx|${key.slice(5)}`] = value;
  return paintOf(ctx, mapped).background ?? [];
}
function masterShapes(ctx: Ctx, master: XmlNode | undefined, slideProps: Props): string {
  if (!master || slideProps["page|presentation:background-objects-visible"] === "false") return "";
  const saved = ctx.scope;
  ctx.scope = "styles";
  const shown = (name: string) => slideProps[`page|presentation:display-${name}`] === "true";
  const out: string[] = [];
  for (const node of elements(master)) {
    const klass = attr(node, "presentation:class");
    const visible =
      !klass ||
      !PLACEHOLDER_CLASSES.has(klass) ||
      (["footer", "date-time", "page-number", "header"].includes(klass) &&
        shown(klass === "date-time" ? "date-time" : klass));
    if (visible) appendFragment(ctx, out, renderShape(ctx, node, "abs"));
  }
  ctx.scope = saved;
  return joinFragments(ctx, out);
}
function renderPresentation(
  ctx: Ctx,
  body: XmlNode,
  slide: number,
): { html: string; width: number; pages: number } {
  const slides = kids(body, "draw:page");
  if (slides.length === 0) throw new OfficeReadError("OFFICE_INVALID");
  const index = Math.min(
    slides.length - 1,
    Math.max(0, Math.trunc(Number.isFinite(slide) ? slide : 0)),
  );
  const page = slides[index];
  ctx.page = { number: index + 1, count: slides.length };
  const masterName = attr(page, "draw:master-page-name");
  const master = masterName ? ctx.book.masters.get(masterName) : undefined;
  const spec = pageSpec(ctx, masterName);
  const sized = Boolean(attr(master, "style:page-layout-name"));
  const width = sized ? spec.width : SLIDE_DEFAULT.width;
  const height = sized ? spec.height : SLIDE_DEFAULT.height;
  const slideProps = resolve(ctx, "drawing-page", attr(page, "draw:style-name"), false).props;
  const background = slideBackground(
    ctx,
    attr(page, "draw:style-name"),
    attr(master, "draw:style-name"),
  );
  const surface = cls(ctx, [
    "position:relative",
    "overflow:hidden",
    `width:${px(width)}`,
    `height:${px(height)}`,
    "background-color:#ffffff",
    ...background,
  ]);
  const shapes = elements(page).filter(
    (c) => !/^(?:presentation:notes|anim:|draw:layer|office:)/.test(c.name),
  );
  const renderedShapes: string[] = [];
  appendFragment(ctx, renderedShapes, masterShapes(ctx, master, slideProps));
  for (const shape of shapes) appendFragment(ctx, renderedShapes, renderShape(ctx, shape, "abs"));
  const html = `<div class="slide"><div class="odf-slide ${surface}">${joinFragments(ctx, renderedShapes)}</div></div>`;
  return { html, width: width + 32, pages: slides.length };
}

// ---------------------------------------------------------------------------------------------
// Entry points.
// ---------------------------------------------------------------------------------------------

const STATIC_CSS = [
  ".odf{font-size:16px;line-height:normal}",
  ".odf p,.odf h1,.odf h2,.odf h3,.odf h4,.odf h5,.odf h6{margin:0;font-weight:inherit;font-size:inherit}",
  ".odf table{border-collapse:collapse}.odf td{vertical-align:top;padding:0}",
  ".odf img{max-width:none}.odf-wrapper{padding:16px}",
  ".odf-page{margin:0 auto 16px;background:#fff;color:#000;box-shadow:0 1px 5px #0002}",
  ".odf-body{flex:1 1 auto}.odf-shape,.odf-frame{pointer-events:none}",
  ".odf-link{cursor:default}.odf-note{display:flex;gap:4px;font-size:.8em}.odf-notes{border-top:1px solid #888;margin-top:12px;padding-top:4px}",
  ".odf-fallback{display:inline-block}",
];

function createContext(
  files: Map<string, Uint8Array>,
  content: XmlNode,
  styles: XmlNode | undefined,
): Ctx {
  const ctx: Ctx = {
    files,
    book: newBook(),
    rules: [],
    ruleIds: new Map(),
    report: new Map(),
    images: { count: 0, pixels: 0, cache: new Map() },
    cells: 0,
    tablePlan: { rows: 0, cells: 0, work: 0, text: 0, depth: 0 },
    fragmentLengths: new WeakMap(),
    fragmentWork: 0,
    notes: [],
    page: { number: 1, count: 1 },
    scope: "content",
    gradients: 0,
    inList: false,
    listLevel: 0,
    listIndent: 0,
    listCounters: new Map(),
    listStack: [],
    fontBytes: 0,
  };
  const stylesRoot = elements(styles)[0];
  const contentRoot = elements(content)[0];
  indexFonts(ctx, first(stylesRoot, "office:font-face-decls"));
  indexFonts(ctx, first(contentRoot, "office:font-face-decls"));
  indexContainer(ctx.book, first(stylesRoot, "office:styles"), ctx.book.named);
  indexContainer(ctx.book, first(stylesRoot, "office:automatic-styles"), ctx.book.autoStyles);
  indexContainer(ctx.book, first(stylesRoot, "office:master-styles"), ctx.book.named);
  indexContainer(ctx.book, first(contentRoot, "office:styles"), ctx.book.named);
  indexContainer(ctx.book, first(contentRoot, "office:automatic-styles"), ctx.book.autoContent);
  const tab =
    lengthToPx(ctx.book.defaults.get("paragraph")?.["para|style:tab-stop-distance"]) ?? 47.24;
  ctx.rules.push(`.odf .odf-tab{display:inline-block;width:${px(Math.max(4, tab))}}`);
  return ctx;
}

export async function renderOdfLayoutReport(
  files: Map<string, Uint8Array>,
  format: "ODT" | "ODP",
  slide: number,
): Promise<OdfLayoutReport> {
  const contentBytes = files.get("content.xml");
  if (!contentBytes) throw new OfficeReadError("OFFICE_INVALID");
  const budget: XmlBudget = { nodes: 0, text: 0, attributes: 0 };
  const content = await parseOfficeXml(contentBytes, budget);
  const stylesBytes = files.get("styles.xml");
  const styles = stylesBytes ? await parseOfficeXml(stylesBytes, budget) : undefined;
  const ctx = createContext(files, content, styles);
  const root = elements(content)[0];
  const office = first(
    first(root, "office:body"),
    format === "ODT" ? "office:text" : "office:presentation",
  );
  if (!office) throw new OfficeReadError("OFFICE_INVALID");
  const rendered =
    format === "ODT" ? renderText(ctx, office) : renderPresentation(ctx, office, slide);
  const css = joinFragments(ctx, [...STATIC_CSS, ...ctx.rules]);
  reserveFragment(
    ctx,
    css.length + rendered.html.length + '<div class="odf"><style></style></div>'.length,
  );
  const body = `<div class="odf"><style>${css}</style>${rendered.html}</div>`;
  if (body.length > LAYOUT_LIMITS.html) throw new OfficeReadError("OFFICE_LIMIT");
  if (rendered.pages > LAYOUT_LIMITS.pages) throw new OfficeReadError("OFFICE_LIMIT");
  const unsupportedCounts = Object.fromEntries([...ctx.report.entries()].filter(([, n]) => n > 0));
  const partial = Object.values(unsupportedCounts).reduce((sum, n) => sum + n, 0);
  return {
    body,
    width: Math.round(rendered.width * 100) / 100,
    pages: rendered.pages,
    partial,
    unsupported: unsupportedCounts,
  };
}

/** Render an ODT (all pages) or one ODP slide to inert HTML. See the module comment for limits. */
export async function renderOdfLayout(
  files: Map<string, Uint8Array>,
  format: "ODT" | "ODP",
  slide: number,
): Promise<OdfLayout> {
  const { body, width, pages, partial } = await renderOdfLayoutReport(files, format, slide);
  return { body, width, pages, partial };
}
