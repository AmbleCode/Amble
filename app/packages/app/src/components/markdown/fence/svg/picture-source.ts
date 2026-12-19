// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/svgReply.ts at 400e2399 (size limit, `<use>` expansion guard, drawing
// only as an image), and github.com/kaishi00/hermes-conduit,
// Conduit/Views/Components/SVGDiagram.swift at ac64adba (validation without a DOM, the theme
// colour written into the image).
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: one DOM-free parser shared by web and phone, and an allowlist sanitiser that
// rebuilds the markup before it becomes an image.

/**
 * An agent's ```svg fence as something safe to hand to an image element.
 *
 * Two things keep a hostile drawing harmless, and either alone should: the markup is parsed and
 * rebuilt here from an allowlist (no script, no handlers, no foreignObject, no outside
 * addresses), and the result is only ever drawn as an image, where browsers run no script and
 * fetch nothing. It is never inserted into a page as markup.
 */
export interface SvgPicture {
  /** `data:image/svg+xml` address of the sanitised drawing. */
  uri: string;
  width: number;
  height: number;
  /** The drawing's own `<title>`, for its alternative text; empty when it has none. */
  title: string;
}

/** Above this the fence stays code. */
export const SVG_MAX_BYTES = 200 * 1024;
/**
 * The most element instances `<use>` may add. `<use>` copies its target's subtree, so a one
 * kilobyte document can expand to billions of elements and freeze the window that draws it.
 */
export const SVG_MAX_USE_INSTANCES = 10_000;
const MAX_DEPTH = 512;
/** How many `<use>` elements may point through one another. */
export const SVG_MAX_USE_DEPTH = 128;

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

interface Element {
  name: string;
  attributes: Map<string, string>;
  children: Array<Element | string>;
}

class Unreadable extends Error {}

const NAME = /[A-Za-z_][\w.:-]*/y;
const SPACE = /[ \t\r\n]*/y;
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeText(raw: string): string {
  return raw.replace(/&([^;&]*)(;?)/g, (_match, body: string, semicolon: string) => {
    if (!semicolon) throw new Unreadable();
    if (Object.hasOwn(NAMED_ENTITIES, body)) return NAMED_ENTITIES[body]!;
    const numeric = /^#(?:x([0-9a-fA-F]+)|(\d+))$/.exec(body);
    if (!numeric) throw new Unreadable();
    const code = numeric[1] ? Number.parseInt(numeric[1], 16) : Number.parseInt(numeric[2]!, 10);
    if (code > 0x10ffff) throw new Unreadable();
    return String.fromCodePoint(code);
  });
}

/** A strict reader for the XML a drawing needs. Anything it does not understand throws. */
function parse(source: string): Element {
  let at = 0;
  const match = (pattern: RegExp): string => {
    pattern.lastIndex = at;
    const found = pattern.exec(source);
    if (!found) throw new Unreadable();
    at = pattern.lastIndex;
    return found[0];
  };
  const skipPast = (terminator: string): void => {
    const end = source.indexOf(terminator, at);
    if (end < 0) throw new Unreadable();
    at = end + terminator.length;
  };
  const skipMisc = (): void => {
    for (;;) {
      match(SPACE);
      if (source.startsWith("<!--", at)) skipPast("-->");
      else if (source.startsWith("<?", at)) skipPast("?>");
      else if (source.startsWith("<!DOCTYPE", at)) {
        const end = source.indexOf(">", at);
        // An internal subset can declare entities that expand without bound.
        if (end < 0 || source.slice(at, end).includes("[")) throw new Unreadable();
        at = end + 1;
      } else return;
    }
  };
  const readStartTag = (): { element: Element; closed: boolean } => {
    at += 1;
    const element: Element = { name: match(NAME), attributes: new Map(), children: [] };
    for (;;) {
      const gap = match(SPACE);
      if (source.startsWith("/>", at)) {
        at += 2;
        return { element, closed: true };
      }
      if (source[at] === ">") {
        at += 1;
        return { element, closed: false };
      }
      if (!gap) throw new Unreadable();
      const name = match(NAME);
      match(SPACE);
      if (source[at] !== "=") throw new Unreadable();
      at += 1;
      match(SPACE);
      const quote = source[at];
      if (quote !== '"' && quote !== "'") throw new Unreadable();
      const end = source.indexOf(quote, at + 1);
      if (end < 0) throw new Unreadable();
      const raw = source.slice(at + 1, end);
      if (raw.includes("<") || element.attributes.has(name)) throw new Unreadable();
      element.attributes.set(name, decodeText(raw));
      at = end + 1;
    }
  };

  skipMisc();
  if (source[at] !== "<") throw new Unreadable();
  const first = readStartTag();
  if (first.element.name !== "svg" || first.closed) throw new Unreadable();
  const open = [first.element];
  while (open.length > 0) {
    const parent = open[open.length - 1]!;
    if (at >= source.length) throw new Unreadable();
    if (source.startsWith("<!--", at)) skipPast("-->");
    else if (source.startsWith("<![CDATA[", at)) {
      const start = at + 9;
      skipPast("]]>");
      parent.children.push(source.slice(start, at - 3));
    } else if (source.startsWith("<?", at)) skipPast("?>");
    else if (source.startsWith("</", at)) {
      at += 2;
      if (match(NAME) !== parent.name) throw new Unreadable();
      match(SPACE);
      if (source[at] !== ">") throw new Unreadable();
      at += 1;
      open.pop();
    } else if (source[at] === "<") {
      const { element, closed } = readStartTag();
      parent.children.push(element);
      if (!closed) {
        if (open.length >= MAX_DEPTH) throw new Unreadable();
        open.push(element);
      }
    } else {
      const next = source.indexOf("<", at);
      if (next < 0) throw new Unreadable();
      parent.children.push(decodeText(source.slice(at, next)));
      at = next;
    }
  }
  skipMisc();
  if (at !== source.length) throw new Unreadable();
  return first.element;
}

/**
 * What a drawing may contain. Left out on purpose: script, foreignObject (arbitrary HTML),
 * handler, audio, video, iframe and anything from another namespace. An element that is not here
 * is removed with everything inside it.
 */
const ELEMENTS = new Set(
  (
    "svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textPath " +
    "title desc style marker linearGradient radialGradient stop pattern clipPath mask filter " +
    "feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting " +
    "feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR " +
    "feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight " +
    "feSpecularLighting feSpotLight feTile feTurbulence image a switch view metadata " +
    "animate animateTransform animateMotion mpath set"
  ).split(" "),
);
const ANIMATIONS = new Set(["animate", "animateTransform", "animateMotion", "set"]);

const LOCAL_REFERENCE_MARKERS = new Set(['"', "'", "(", ")", "\\", "%"]);

function isLocalReference(value: string): boolean {
  if (!value.startsWith("#") || value.length < 2) return false;
  for (let index = 1; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x20 || LOCAL_REFERENCE_MARKERS.has(value[index]!)) return false;
  }
  return true;
}
const EMBEDDED_BITMAP = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]*$/i;

/**
 * CSS with every outside address taken out, or null when it is written in a way that could hide
 * one (escapes, image functions that take a bare string).
 */
function sanitizeCss(css: string): string | null {
  const plain = css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, " ");
  if (/\\|image-set|image\s*\(|src\s*\(|cross-fade|expression/i.test(plain)) return null;
  const cleaned = plain
    .replace(/@import\b(?:"[^"]*"|'[^']*'|\([^)]*\)|[^;"'(])*;?/gi, "")
    .replace(/url\s*\(\s*(?!["']?#)(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, "none");
  return /@import|url\s*\((?!\s*["']?#)/i.test(cleaned) ? null : cleaned;
}

function sanitizeAttribute(element: string, name: string, value: string): string | null {
  if (name === "href" || name === "xlink:href") {
    if (isLocalReference(value)) return value;
    const bitmapHolder = element === "image" || element === "feImage";
    return bitmapHolder && EMBEDDED_BITMAP.test(value) ? value : null;
  }
  if (name === "xml:space") return value;
  // Namespace declarations are written by `serialize`; other prefixes belong to editors.
  if (name.includes(":") || name === "xmlns") return null;
  const lower = name.toLowerCase();
  if (lower.startsWith("on") || lower === "src") return null;
  if (lower === "style") return sanitizeCss(value);
  if (value.includes("\\") || /url\s*\(/i.test(value)) return sanitizeCss(value);
  return value;
}

function sanitizeElement(element: Element): Element | null {
  if (!ELEMENTS.has(element.name)) return null;
  if (ANIMATIONS.has(element.name)) {
    const target = element.attributes.get("attributeName")?.trim().toLowerCase() ?? "";
    if (target.startsWith("on") || target.endsWith("href")) return null;
  }
  const attributes = new Map<string, string>();
  for (const [name, value] of element.attributes) {
    const kept = sanitizeAttribute(element.name, name, value);
    if (kept !== null) attributes.set(name, kept);
  }
  if (element.name === "style") {
    const css = sanitizeCss(element.children.filter((c) => typeof c === "string").join(""));
    return css === null ? null : { name: "style", attributes, children: [css] };
  }
  const children: Element["children"] = [];
  for (const child of element.children) {
    if (typeof child === "string") children.push(child);
    else {
      const kept = sanitizeElement(child);
      if (kept) children.push(kept);
    }
  }
  // A link is drawn as a plain group: an image cannot be clicked through anyway.
  if (element.name === "a") {
    attributes.delete("href");
    attributes.delete("xlink:href");
  }
  return { name: element.name, attributes, children };
}

const isUse = (element: Element): boolean =>
  // By local name: a prefixed `<s:use>` is still a `<use>` when the prefix names SVG.
  element.name.slice(element.name.indexOf(":") + 1) === "use";

interface UseCost {
  weight: number;
  depth: number;
}
const REFUSED: UseCost = { weight: Infinity, depth: Infinity };

/**
 * How many element instances the document's `<use>` elements add. Infinity, which refuses the
 * drawing, for a cycle, a chain past SVG_MAX_USE_DEPTH, or a reference that is not plainly `#` and
 * an id the document holds: browsers decode and trim references, so any other spelling could name
 * a target this count does not see. Read on the markup as written, before sanitising.
 */
function countUseInstances(root: Element): number {
  const byId = new Map<string, Element>();
  let own = 0;
  const index = (element: Element): void => {
    own += 1;
    const id = element.attributes.get("id");
    if (id && !byId.has(id)) byId.set(id, element);
    for (const child of element.children) if (typeof child !== "string") index(child);
  };
  index(root);
  const known = new Map<Element, UseCost>();
  const open = new Set<Element>();
  const walk = (element: Element, chain: number): UseCost => {
    if (chain > SVG_MAX_USE_DEPTH || open.has(element)) return REFUSED;
    const cached = known.get(element);
    if (cached) return cached;
    open.add(element);
    let weight = 1;
    let depth = 0;
    for (const child of element.children) {
      if (typeof child === "string") continue;
      const cost = walk(child, chain);
      weight += cost.weight;
      depth = Math.max(depth, cost.depth);
    }
    if (isUse(element)) {
      const targets = [element.attributes.get("href"), element.attributes.get("xlink:href")]
        .filter((value): value is string => value !== undefined)
        .map((value) => (isLocalReference(value) ? byId.get(value.slice(1)) : undefined));
      if (targets.includes(undefined)) weight = Infinity;
      // `href` wins over `xlink:href`; the target is drawn once.
      else if (targets[0]) {
        const cost = walk(targets[0], chain + 1);
        weight += cost.weight;
        depth = Math.max(depth, cost.depth + 1);
      }
    }
    open.delete(element);
    const cost = depth > SVG_MAX_USE_DEPTH ? REFUSED : { weight, depth };
    known.set(element, cost);
    return cost;
  };
  return walk(root, 0).weight - own;
}

function titleOf(root: Element): string {
  const textOf = (element: Element): string =>
    element.children.map((child) => (typeof child === "string" ? child : textOf(child))).join("");
  const title = root.children.find(
    (child): child is Element => typeof child !== "string" && child.name === "title",
  );
  return title ? textOf(title).replace(/\s+/g, " ").trim().slice(0, 120) : "";
}

const escapeText = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (value: string): string => escapeText(value).replace(/"/g, "&quot;");

function usesXlink(element: Element): boolean {
  return (
    element.attributes.has("xlink:href") ||
    element.children.some((child) => typeof child !== "string" && usesXlink(child))
  );
}

function serialize(element: Element, root = false): string {
  let out = `<${element.name}`;
  if (root) {
    out += ` xmlns="${SVG_NS}"`;
    if (usesXlink(element)) out += ` xmlns:xlink="${XLINK_NS}"`;
  }
  for (const [name, value] of element.attributes) out += ` ${name}="${escapeAttribute(value)}"`;
  if (element.children.length === 0) return `${out}/>`;
  out += ">";
  for (const child of element.children) {
    out += typeof child === "string" ? escapeText(child) : serialize(child);
  }
  return `${out}</${element.name}>`;
}

function pixels(value: string | undefined): number | null {
  const found = value ? /^\s*(\d*\.?\d+)\s*(?:px)?\s*$/.exec(value) : null;
  const size = found ? Number(found[1]) : 0;
  return size > 0 && Number.isFinite(size) ? size : null;
}

function measure(root: Element): { width: number; height: number } {
  const width = pixels(root.attributes.get("width"));
  const height = pixels(root.attributes.get("height"));
  const box = root.attributes
    .get("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box?.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0) {
    const ratio = box[3]! / box[2]!;
    if (width) return { width, height: height ?? width * ratio };
    if (height) return { width: height / ratio, height };
    return { width: box[2]!, height: box[3]! };
  }
  // Without a viewBox a drawing is cropped, not scaled, when the column is narrower than it.
  if (width && height) root.attributes.set("viewBox", `0 0 ${width} ${height}`);
  // 300 by 150 is the size browsers give an SVG that states none.
  return { width: width ?? 300, height: height ?? 150 };
}

/** The sanitised markup of a drawing, or null when the fence should stay code. */
export function sanitizeSvg(
  source: string,
): { svg: string; width: number; height: number; title: string } | null {
  const trimmed = source.trim();
  // Cheap first: a fence that is still streaming in fails here on every frame.
  if (!trimmed.endsWith(">") || !trimmed.startsWith("<")) return null;
  if (trimmed.length > SVG_MAX_BYTES || new TextEncoder().encode(trimmed).length > SVG_MAX_BYTES)
    return null;
  try {
    const written = parse(trimmed);
    const namespace = written.attributes.get("xmlns");
    if (namespace !== undefined && namespace !== SVG_NS) return null;
    if (countUseInstances(written) > SVG_MAX_USE_INSTANCES) return null;
    const root = sanitizeElement(written);
    if (!root) return null;
    const size = measure(root);
    return { svg: serialize(root, true), title: titleOf(root), ...size };
  } catch {
    // Not well-formed, or nested past what the stack holds: show the code.
    return null;
  }
}

const CACHE_LIMIT = 100;
const cache = new Map<string, SvgPicture | null>();

/**
 * The colour `currentColor` takes where the drawing sets none. A page's colour never reaches
 * inside an image, so it is written in; `:where` has no specificity, so the drawing's own wins.
 */
function withThemeColor(svg: string, color: string): string {
  const open = svg.indexOf(">") + 1;
  if (svg[open - 2] === "/") return svg;
  const style = `<style>:where(:root:not([color])){color:${color}}</style>`;
  return svg.slice(0, open) + style + svg.slice(open);
}

/** `color` is the reply's text colour. Whether a fence can be drawn does not depend on it. */
export function svgPicture(source: string, color?: string): SvgPicture | null {
  const key = color ? `${color}\u0000${source}` : source;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const clean = sanitizeSvg(source);
  if (!clean) return null;
  const svg = color ? withThemeColor(clean.svg, color) : clean.svg;
  let picture: SvgPicture;
  try {
    picture = {
      uri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      width: clean.width,
      height: clean.height,
      title: clean.title,
    };
  } catch {
    // A lone surrogate cannot be encoded.
    return null;
  }
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, picture);
  return picture;
}
