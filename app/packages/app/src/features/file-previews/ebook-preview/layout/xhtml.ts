import { refuse } from "@/features/file-previews/archive-preview";
import { sanitizeStyleAttribute, type CssOptions } from "./css";
import { LAYOUT_LIMITS } from "./limits";
import { bump, EXTERNAL, prepareSvgTree, serializeSvg, type Counter } from "./svg";
import type { XmlNode } from "./xml-tree";
import { requireLayoutActive, type LayoutActivity } from "./activity";

/** Lookups for admitted package assets, relative to the chapter being sanitized. */
export interface MarkupAssets {
  reservePixels?(pixels: number): boolean;
  image(href: string): string | undefined;
  media(href: string, kind: "audio" | "video"): string | undefined;
  css: CssOptions;
}
export interface MarkupResult {
  /** Inert body markup (no html/head/body wrapper). */
  body: string;
  bodyAttributes: string;
  htmlAttributes: string;
  /** Linked stylesheet hrefs, in document order (package-relative, unresolved). */
  styleSheets: string[];
  /** Raw inline `<style>` contents, in document order. */
  inlineStyles: string[];
  viewport?: { width?: number; height?: number };
  /** Visual content that was not shown (counts toward "partial"). */
  unsupported: Counter;
  /** Interactive or active content removed by design (scripts, forms, handlers). */
  removed: Counter;
}

const ALLOWED = new Set(
  (
    "a abbr address article aside b bdi bdo blockquote br caption cite code col colgroup dd del dfn div dl dt em " +
    "figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr i img ins kbd li main mark nav ol p pre q rp rt " +
    "ruby s samp section small span strong sub sup table tbody td tfoot th thead time tr u ul var wbr audio video source"
  ).split(" "),
);
const RENAMED: Record<string, string> = {
  details: "div",
  summary: "div",
  fieldset: "div",
  legend: "div",
  dialog: "div",
  menu: "ul",
  dir: "ul",
  center: "div",
  label: "span",
  font: "span",
  tt: "code",
  strike: "s",
  big: "span",
  acronym: "abbr",
};
const VOID = new Set(["br", "hr", "img", "wbr", "source", "col"]);
const DROP_WITH_CONTENT = new Set([
  "script",
  "noscript",
  "template",
  "object",
  "embed",
  "iframe",
  "frame",
  "frameset",
  "applet",
  "canvas",
  "form",
  "select",
  "textarea",
  "button",
  "input",
  "map",
  "area",
]);
const UNSUPPORTED_EMBED = new Set([
  "object",
  "embed",
  "iframe",
  "frame",
  "frameset",
  "applet",
  "canvas",
]);
const FORM_CONTROLS = new Set(["form", "select", "textarea", "button", "input"]);
const MATH = new Set(
  "math mi mn mo mrow msup msub msubsup mfrac msqrt mroot mtext mspace mfenced mtable mtr mtd munder mover munderover mstyle mpadded menclose semantics annotation".split(
    " ",
  ),
);
const MATH_ATTRS = new Set([
  "display",
  "mathvariant",
  "stretchy",
  "fence",
  "separator",
  "linethickness",
  "columnspan",
  "rowspan",
]);

const SAFE_TOKEN = /^[\w\-:.\s]{1,300}$/;
const NUMBER = /^\d{1,5}(?:\.\d{1,3})?%?$/;
const SMALL_INT = /^\d{1,4}$/;
const MEDIA_TYPE = /^(?:audio|video)\/[\w.+-]+(?:\s*;\s*codecs\s*=\s*"?[\w.,\s-]+"?)?$/i;
const SIMPLE_COLOR = /^#?[\w]{3,20}$/;

const escText = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (value: string) => escText(value).replace(/"/g, "&quot;");
const stripControls = (value: string) => {
  let out = "";
  for (const ch of value) if (ch.charCodeAt(0) >= 32 || ch === "\t") out += ch;
  return out;
};

type Attrs = Record<string, string>;

/** Asset lookups never see a scheme or network-path reference. */
const packageImage = (assets: MarkupAssets, href: string | undefined) =>
  href && !EXTERNAL.test(href) ? assets.image(href) : undefined;
const packageMedia = (assets: MarkupAssets, href: string | undefined, kind: "audio" | "video") =>
  href && !EXTERNAL.test(href) ? assets.media(href, kind) : undefined;
interface Frame {
  /** Emitted tag name, or undefined when the element's children are emitted without it. */
  tag?: string;
  skip: boolean;
  out: number;
  media?: { sources: number };
  style?: boolean;
  math?: boolean;
}
interface State {
  outputChars: number;
  imageUses: number;
  mediaUses: { audio: number; video: number };
  out: string[];
  stack: Frame[];
  skipDepth: number;
  headDepth: number;
  svg?: { root: XmlNode; stack: XmlNode[] };
  styleBuffer: string[];
  nodes: number;
  text: number;
  result: MarkupResult;
  assets: MarkupAssets;
}

function cleanGlobal(
  name: string,
  value: string,
  assets: MarkupAssets,
  result: MarkupResult,
): string | undefined {
  if (name === "class" || name === "id")
    return SAFE_TOKEN.test(value) ? ` ${name}="${escAttr(value)}"` : undefined;
  if (name === "lang" || name === "xml:lang")
    return /^[\w-]{1,35}$/.test(value) ? ` lang="${escAttr(value)}"` : undefined;
  if (name === "dir") return /^(?:ltr|rtl|auto)$/.test(value) ? ` dir="${value}"` : undefined;
  if (name === "title" || name === "aria-label")
    return ` ${name}="${escAttr(stripControls(value).slice(0, 500))}"`;
  if (name === "role") return /^[a-z-]{1,40}$/.test(value) ? ` role="${value}"` : undefined;
  if (name === "hidden") return " hidden";
  if (name === "style") {
    const cleaned = sanitizeStyleAttribute(value, assets.css);
    for (const [key, n] of Object.entries(cleaned.dropped)) bump(result.removed, key, n);
    return cleaned.css ? ` style="${escAttr(cleaned.css)}"` : undefined;
  }
  return undefined;
}

const TABLE_ATTRS: Record<string, RegExp> = {
  colspan: SMALL_INT,
  rowspan: SMALL_INT,
  span: SMALL_INT,
  scope: /^(?:row|col|rowgroup|colgroup)$/,
  width: NUMBER,
  height: NUMBER,
  border: SMALL_INT,
  cellpadding: SMALL_INT,
  cellspacing: SMALL_INT,
  align: /^(?:left|center|right|justify)$/,
  valign: /^(?:top|middle|bottom|baseline)$/,
  bgcolor: SIMPLE_COLOR,
};
const LIST_ATTRS: Record<string, RegExp> = {
  start: /^-?\d{1,6}$/,
  value: /^-?\d{1,6}$/,
  reversed: /^$|^reversed$/,
  type: /^[1aAiI]$|^(?:disc|circle|square)$/,
};

/** Bound base64/markup expansion before collecting another fragment or joining it. */
function appendMarkup(state: State, fragment: string): void {
  if (fragment.length > LAYOUT_LIMITS.html - state.outputChars)
    refuse("EPUB_LAYOUT_LIMIT", "This chapter's markup exceeds the display limit.");
  state.outputChars += fragment.length;
  state.out.push(fragment);
}
function truncateMarkup(state: State, length: number): void {
  while (state.out.length > length) state.outputChars -= state.out.pop()!.length;
}
function cleanElementAttribute(tag: string, name: string, value: string): string | undefined {
  const table = [
    "table",
    "td",
    "th",
    "tr",
    "col",
    "colgroup",
    "tbody",
    "thead",
    "tfoot",
    "caption",
  ];
  if (table.includes(tag) && TABLE_ATTRS[name]?.test(value)) return ` ${name}="${escAttr(value)}"`;
  if (["ol", "ul", "li"].includes(tag) && LIST_ATTRS[name]?.test(value))
    return ` ${name}="${escAttr(value)}"`;
  if (
    ["img", "audio", "video"].includes(tag) &&
    ["width", "height"].includes(name) &&
    NUMBER.test(value)
  )
    return ` ${name}="${escAttr(value)}"`;
  if (tag === "img" && name === "alt")
    return ` alt="${escAttr(stripControls(value).slice(0, 1000))}"`;

  if (tag === "hr" && name === "width" && NUMBER.test(value)) return ` width="${escAttr(value)}"`;
  // Only in-document fragments stay navigable; every other link is inert text.
  if (tag === "a" && name === "href" && /^#[\w\-:.]{1,300}$/.test(value))
    return ` href="${escAttr(value)}"`;
  return undefined;
}

function elementAttributes(tag: string, attrs: Attrs, state: State, frame: Frame): string {
  let out = "";
  for (const [rawName, value] of Object.entries(attrs)) {
    const name = rawName.toLowerCase();
    if (name.startsWith("on")) continue;
    out +=
      cleanGlobal(name, value, state.assets, state.result) ??
      cleanElementAttribute(tag, name, value) ??
      "";
  }
  if (tag === "audio" || tag === "video") {
    const src = packageMedia(state.assets, attrs.src, tag);
    if (src) {
      out += ` src="${src}"`;
      frame.media = { sources: 1 };
    } else frame.media = { sources: 0 };
    out += ' controls preload="metadata"';
    if (tag === "video" && attrs.poster) {
      const poster = packageImage(state.assets, attrs.poster);
      if (poster) out += ` poster="${poster}"`;
      else bump(state.result.unsupported, "video-poster");
    }
    if (attrs.muted !== undefined) out += " muted";
    if (attrs.playsinline !== undefined) out += " playsinline";
  }
  return out;
}

function openImage(attrs: Attrs, state: State): string {
  const src = packageImage(state.assets, attrs.src);
  const alt = stripControls(attrs.alt ?? "").slice(0, 1000);
  if (!src) {
    bump(state.result.unsupported, "image");
    return `<span class="amble-missing" role="img" data-missing="image" aria-label="${escAttr(alt)}">${escText(alt)}</span>`;
  }
  const frame: Frame = { skip: false, out: 0 };
  return `<img src="${src}"${elementAttributes("img", attrs, state, frame)}>`;
}

function openSource(
  attrs: Attrs,
  state: State,
  parent: Frame | undefined,
  kind: "audio" | "video" | undefined,
): string {
  const src = kind ? packageMedia(state.assets, attrs.src, kind) : undefined;
  // A source that cannot be admitted only matters if no other source remains (see closeElement).
  if (!src || !parent?.media) return "";
  parent.media.sources += 1;
  const type = attrs.type && MEDIA_TYPE.test(attrs.type) ? ` type="${escAttr(attrs.type)}"` : "";
  return `<source src="${src}"${type}>`;
}

function readViewport(content: string): MarkupResult["viewport"] {
  const read = (key: string) => {
    const match = new RegExp(`${key}\\s*=\\s*(\\d{2,5})(?:px)?`, "i").exec(content);
    return match ? Number(match[1]) : undefined;
  };
  const viewport = { width: read("width"), height: read("height") };
  return viewport.width || viewport.height ? viewport : undefined;
}

function handleHead(name: string, attrs: Attrs, state: State): boolean {
  if (name === "link") {
    if (/\bstylesheet\b/i.test(attrs.rel ?? "") && attrs.href)
      state.result.styleSheets.push(attrs.href);
    return true;
  }
  if (name === "meta") {
    if ((attrs.name ?? "").toLowerCase() === "viewport")
      state.result.viewport = readViewport(attrs.content ?? "");
    return true;
  }
  return false;
}

function mathAttributes(attrs: Attrs): string {
  let out = "";
  for (const [name, value] of Object.entries(attrs))
    if (MATH_ATTRS.has(name.toLowerCase()) && /^[\w.\-%]{1,20}$/.test(value))
      out += ` ${name.toLowerCase()}="${value}"`;
  return out;
}

function openUnknown(name: string, state: State, frame: Frame): void {
  if (DROP_WITH_CONTENT.has(name)) {
    frame.skip = true;
    state.skipDepth += 1;
    if (UNSUPPORTED_EMBED.has(name)) bump(state.result.unsupported, `embedded:${name}`);
    else bump(state.result.removed, FORM_CONTROLS.has(name) ? "form-control" : name);
  }
}

function mediaKind(stack: readonly Frame[]): "audio" | "video" | undefined {
  const parent = stack.toReversed().find((f) => f.media);
  return parent?.tag === "audio" || parent?.tag === "video" ? parent.tag : undefined;
}

function openSpecial(name: string, attrs: Attrs, state: State, frame: Frame): boolean {
  if (name === "svg") {
    const root: XmlNode = { name: "svg", attributes: attrs, children: [], text: "" };
    state.svg = { root, stack: [root] };
    return true;
  }
  if (name === "img") {
    if (state.imageUses >= LAYOUT_LIMITS.images.count) {
      bump(state.result.unsupported, "image");
      appendMarkup(state, '<span class="amble-missing" data-missing="image"></span>');
      return true;
    }
    state.imageUses += 1;
    appendMarkup(state, openImage(attrs, state));
    return true;
  }
  if (name === "source") {
    appendMarkup(
      state,
      openSource(
        attrs,
        state,
        state.stack.toReversed().find((f) => f.media),
        mediaKind(state.stack),
      ),
    );
    return true;
  }
  if (MATH.has(name)) {
    frame.tag = name;
    frame.math = true;
    appendMarkup(state, `<${name}${mathAttributes(attrs)}>`);
    return true;
  }
  return false;
}

function admitMediaTag(tag: string, state: State, frame: Frame): boolean {
  if (tag === "audio" || tag === "video") {
    if (state.mediaUses[tag] >= LAYOUT_LIMITS.media.count) {
      frame.skip = true;
      state.skipDepth += 1;
      bump(state.result.unsupported, tag);
      appendMarkup(state, `<span class="amble-missing" data-missing="${tag}"></span>`);
      return false;
    }
    state.mediaUses[tag] += 1;
  }
  return true;
}

function openElement(name: string, attrs: Attrs, state: State): void {
  const frame: Frame = { skip: false, out: state.out.length };
  state.stack.push(frame);
  if (state.skipDepth > 0) {
    frame.skip = true;
    state.skipDepth += 1;
    return;
  }
  if (state.headDepth > 0 || name === "head") {
    if (name === "head") state.headDepth += 1;
    else if (name === "style") frame.style = true;
    else handleHead(name, attrs, state);
    frame.skip = name !== "style";
    if (name === "head") frame.skip = false;
    return;
  }
  if (name === "html" || name === "body") return;
  if (name === "style") {
    frame.style = true;
    return;
  }
  if (name === "link" || name === "meta") {
    handleHead(name, attrs, state);
    frame.skip = true;
    return;
  }
  if (openSpecial(name, attrs, state, frame)) return;
  openUnknown(name, state, frame);
  if (frame.skip) return;
  const tag = ALLOWED.has(name) ? name : RENAMED[name];
  if (!tag) return;
  if (!admitMediaTag(tag, state, frame)) return;
  frame.tag = tag;
  const extra = name === "center" ? ' style="text-align:center"' : "";
  appendMarkup(state, `<${tag}${elementAttributes(tag, attrs, state, frame)}${extra}>`);
}

function closeElement(name: string, state: State): void {
  const frame = state.stack.pop();
  if (!frame) return;
  if (frame.skip) {
    if (state.skipDepth > 0) state.skipDepth -= 1;
    return;
  }
  if (frame.style) return;
  if (name === "head") {
    state.headDepth = Math.max(0, state.headDepth - 1);
    return;
  }
  if (frame.tag && !VOID.has(frame.tag)) {
    if (frame.media && frame.media.sources === 0) {
      truncateMarkup(state, frame.out);
      bump(state.result.unsupported, frame.tag === "audio" ? "audio" : "video");
      appendMarkup(state, `<span class="amble-missing" data-missing="${frame.tag}"></span>`);
      return;
    }
    appendMarkup(state, `</${frame.tag}>`);
  }
}

function svgOpen(name: string, attrs: Attrs, state: State): boolean {
  const svg = state.svg;
  if (!svg) return false;
  const node: XmlNode = { name, attributes: attrs, children: [], text: "" };
  svg.stack[svg.stack.length - 1].children.push(node);
  svg.stack.push(node);
  return true;
}

function finishSvg(state: State): void {
  const svg = state.svg;
  if (!svg) return;
  state.svg = undefined;
  prepareSvgTree(
    svg.root,
    { image: (href) => packageImage(state.assets, href) },
    state.result.unsupported,
  );
  const rendered = serializeSvg(svg.root, state.result.unsupported, state.assets.reservePixels);
  if (rendered.ok) appendMarkup(state, rendered.markup);
  else appendMarkup(state, '<span class="amble-missing" data-missing="svg"></span>');
}

/**
 * Turn chapter XHTML into inert body markup. Only an allow-list of elements and attributes
 * survives; scripts, forms, embedded objects, handlers, links, remote URLs and unadmitted assets
 * are removed, and what was visual is counted in `unsupported`. Inline SVG goes through the shared
 * safe-SVG subset. Throws the reader's refusal errors for entity declarations and over-limit input.
 */
export async function sanitizeXhtml(
  source: string,
  assets: MarkupAssets,
  activity: LayoutActivity = {},
): Promise<MarkupResult> {
  requireLayoutActive(activity);
  if (source.length > LAYOUT_LIMITS.chapterBytes)
    refuse("EPUB_MEMBER_LIMIT", "This chapter exceeds the layout limit.");
  if (/<!\s*ENTITY|<!DOCTYPE[^>]*\[/i.test(source))
    refuse("EPUB_XML_ENTITY", "EPUB entity declarations cannot be rendered.");
  const { Parser } = await import("htmlparser2");
  requireLayoutActive(activity);
  const result: MarkupResult = {
    body: "",
    bodyAttributes: "",
    htmlAttributes: "",
    styleSheets: [],
    inlineStyles: [],
    unsupported: {},
    removed: {},
  };
  const state: State = {
    outputChars: 0,
    imageUses: 0,
    mediaUses: { audio: 0, video: 0 },
    out: [],
    stack: [],
    skipDepth: 0,
    headDepth: 0,
    styleBuffer: [],
    nodes: 0,
    text: 0,
    result,
    assets,
  };
  const parser = new Parser(
    {
      onopentag(rawName, rawAttrs) {
        if (++state.nodes > LAYOUT_LIMITS.nodes || state.stack.length >= LAYOUT_LIMITS.depth)
          refuse("EPUB_CHAPTER_STRUCTURE", "This chapter exceeds the layout structure limit.");
        // SVG keeps its case (viewBox, linearGradient); HTML is folded to lower case.
        if (state.svg) {
          svgOpen(rawName, rawAttrs, state);
          return;
        }
        const name = rawName.toLowerCase();
        const attrs = name === "svg" ? rawAttrs : lowerKeys(rawAttrs);
        if (name === "html" && state.skipDepth === 0)
          result.htmlAttributes = pickRootAttributes(attrs, assets, result);
        if (name === "body" && state.skipDepth === 0)
          result.bodyAttributes = pickRootAttributes(attrs, assets, result);
        openElement(name, attrs, state);
      },
      ontext(value) {
        const top = state.stack[state.stack.length - 1];
        if (state.svg) {
          state.svg.stack[state.svg.stack.length - 1].children.push({
            name: "#text",
            attributes: {},
            children: [],
            text: value,
          });
          return;
        }
        if (top?.style && !state.skipDepth) {
          state.styleBuffer.push(value);
          return;
        }
        if (state.skipDepth > 0 || state.headDepth > 0) return;
        if ((state.text += value.length) > LAYOUT_LIMITS.text)
          refuse("EPUB_TEXT_LIMIT", "This chapter exceeds the text layout limit.");
        appendMarkup(state, escText(value));
      },
      onclosetag(name) {
        if (state.svg) {
          const svg = state.svg;
          svg.stack.pop();
          if (svg.stack.length === 0) {
            state.stack.pop();
            finishSvg(state);
          }
          return;
        }
        const top = state.stack[state.stack.length - 1];
        if (top?.style && !state.skipDepth) {
          result.inlineStyles.push(state.styleBuffer.join(""));
          state.styleBuffer = [];
        }
        closeElement(name.toLowerCase(), state);
      },
    },
    {
      decodeEntities: true,
      recognizeSelfClosing: true,
      lowerCaseTags: false,
      lowerCaseAttributeNames: false,
    },
  );
  parser.write(source);
  parser.end();
  requireLayoutActive(activity);
  result.body = state.out.join("");
  return result;
}

function lowerKeys(attrs: Attrs): Attrs {
  const out: Attrs = {};
  for (const [key, value] of Object.entries(attrs)) out[key.toLowerCase()] = value;
  return out;
}

function pickRootAttributes(attrs: Attrs, assets: MarkupAssets, result: MarkupResult): string {
  let out = "";
  for (const [rawName, value] of Object.entries(attrs)) {
    const name = rawName.toLowerCase();
    if (!["class", "style", "lang", "xml:lang", "dir"].includes(name)) continue;
    out += cleanGlobal(name, value, assets, result) ?? "";
  }
  return out;
}
