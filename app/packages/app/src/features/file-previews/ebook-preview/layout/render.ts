import { requireLayoutActive, type LayoutActivity } from "./activity";
import { publicationSelector } from "./scope-css";
import { decodeArchiveText, refuse } from "@/features/file-previews/archive-preview";
import { LAYOUT_CSP } from "@/features/file-previews/office-preview/rendering/index";
import type { EbookChapter, EbookModel, EbookPackage, EbookRendition } from "../model";
import { AssetBroker, AssetCache, type AssetKind } from "./assets";
import { extractImports, sanitizeCss, type CssOptions } from "./css";
import { finalOfflineCss } from "./guards";
import { LAYOUT_LIMITS } from "./limits";
import { bump, type Counter } from "./svg";
import { sanitizeXhtml, type MarkupAssets, type MarkupResult } from "./xhtml";

/** A chapter prepared for an inert frame, with an account of everything that is not shown. */
export interface LayoutDocument {
  /** Complete, self-contained document for an opaque, scriptless frame. */
  srcdoc: string;
  /** Sanitized styled fragment for the Root-owned isolated viewport surface. */
  body: string;
  rendition: EbookRendition;
  /** Fixed-layout page geometry, when the publication supplied it. */
  size?: { width: number; height: number };
  /** Visual content that could not be shown (drives a "partial" status). */
  unsupported: Counter;
  /** Scripts, forms and other active content removed by design. */
  removed: Counter;
  /** Asset admission denials by `<kind>-<reason>`. */
  denied: Counter;
  /** The publication's own stylesheet bytes were applied. */
  styled: boolean;
}

interface Sheet {
  path: string;
  text: string;
}

const VISUAL_CSS_LOSSES = new Set(["css-url", "font-face-unusable", "css-size"]);

/** Default page, applied beneath the publication's own styles (zero specificity). */
const BASE_CSS =
  ":where(html){-webkit-text-size-adjust:100%}:where(body){margin:0;padding:1em;color:#111;background:#fff;overflow-wrap:break-word}" +
  ":where(img,svg,video,canvas){max-width:100%}:where(img,video){height:auto}" +
  ".amble-missing{display:inline-block;min-width:1.5em;min-height:1em;border:1px dashed #8886;color:#666;font:12px/1.4 sans-serif;padding:2px 6px}" +
  "audio,video{display:block;max-width:100%}";
const FIXED_CSS = (width: number, height: number) =>
  `html,body{margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden}body{position:relative}`;

export function clampViewport(
  viewport: MarkupResult["viewport"],
): { width: number; height: number } | undefined {
  if (!viewport?.width || !viewport.height) return undefined;
  const { min, max } = LAYOUT_LIMITS.viewport;
  const inside = (value: number) => value >= min && value <= max;
  return inside(viewport.width) && inside(viewport.height)
    ? { width: viewport.width, height: viewport.height }
    : undefined;
}

/** Stylesheets linked from the chapter, with their leading imports, in cascade order. */
async function loadSheets(
  publication: EbookPackage,
  base: string,
  hrefs: string[],
  unsupported: Counter,
  activity: LayoutActivity,
): Promise<Sheet[]> {
  const sheets: Sheet[] = [];
  const seen = new Set<string>();
  let total = 0;
  const visit = async (from: string, href: string, depth: number): Promise<void> => {
    requireLayoutActive(activity);
    const path = publication.resolve(from, href);
    const resource = path ? publication.resource(path) : undefined;
    if (path && seen.has(path)) return;
    if (path) seen.add(path);
    const usable =
      resource &&
      (resource.mediaType === "text/css" || resource.mediaType === "text/plain") &&
      resource.size <= LAYOUT_LIMITS.css.member;
    if (!path || !resource || !usable || sheets.length >= LAYOUT_LIMITS.css.sheets) {
      bump(unsupported, "stylesheet");
      return;
    }
    let text: string;
    try {
      const bytes = await resource.read();
      requireLayoutActive(activity);
      text = decodeArchiveText(bytes, LAYOUT_LIMITS.css.member);
    } catch {
      requireLayoutActive(activity);
      bump(unsupported, "stylesheet");
      return;
    }
    if ((total += text.length) > LAYOUT_LIMITS.css.total) {
      bump(unsupported, "stylesheet");
      return;
    }
    const { imports, rest } = extractImports(text);
    if (depth < LAYOUT_LIMITS.css.importDepth)
      for (const next of imports) await visit(path, next, depth + 1);
    else if (imports.length) bump(unsupported, "stylesheet");
    sheets.push({ path, text: rest });
  };
  for (const href of hrefs) await visit(base, href, 0);
  return sheets;
}

/** Package-relative url resolution for CSS: records the request, answers only what was admitted. */
function cssResolver(
  broker: AssetBroker,
  publication: EbookPackage,
  base: string,
): CssOptions["resolve"] {
  return (url, kind) => {
    const path = publication.resolve(base, url);
    if (!path) return undefined;
    broker.want(path, kind);
    return broker.get(path, kind);
  };
}

function cssFor(
  broker: AssetBroker,
  publication: EbookPackage,
  base: string,
  losses: { unsupported: Counter; removed: Counter },
) {
  const resolve = cssResolver(broker, publication, base);
  return (text: string) => {
    const { css, dropped } = sanitizeCss(text, { resolve, maxBytes: LAYOUT_LIMITS.css.total });
    for (const [key, count] of Object.entries(dropped))
      bump(VISUAL_CSS_LOSSES.has(key) ? losses.unsupported : losses.removed, key, count);
    return css;
  };
}

function markupAssets(
  broker: AssetBroker,
  publication: EbookPackage,
  base: string,
  css: CssOptions,
  chargePixels = false,
): MarkupAssets {
  const lookup = (href: string, kind: AssetKind) => {
    const path = publication.resolve(base, href);
    if (!path) return undefined;
    broker.want(path, kind);
    return broker.get(path, kind);
  };
  return {
    image: (href) => lookup(href, "image"),
    media: (href, kind) => lookup(href, kind),
    css,
    reservePixels: chargePixels ? (pixels) => broker.reservePixels(pixels) : undefined,
  };
}

function assemble(parts: {
  body: string;
  htmlAttributes: string;
  bodyAttributes: string;
  css: string;
  size?: { width: number; height: number };
  rendition: EbookRendition;
}): string {
  const page = parts.rendition === "pre-paginated" ? parts.size : undefined;
  const fixed = page ? FIXED_CSS(page.width, page.height) : "";
  const viewport = page ? `width=${page.width}` : "width=device-width,initial-scale=1";
  return (
    `<!doctype html><html${parts.htmlAttributes}><head><meta charset="utf-8">` +
    `<meta name="viewport" content="${viewport}">` +
    `<meta http-equiv="Content-Security-Policy" content="${LAYOUT_CSP}">` +
    `<title></title><style>${BASE_CSS}</style><style>${parts.css}</style>` +
    (fixed ? `<style>${fixed}</style>` : "") +
    `</head><body${parts.bodyAttributes}>${parts.body}</body></html>`
  );
}

/** Root owns the outer document and its only permitted script; publication CSS stays scoped. */
function surfaceBody(
  body: string,
  html: string,
  attributes: string,
  css: string,
  size: LayoutDocument["size"],
): string {
  const fixed = size
    ? `width:${size.width}px;height:${size.height}px;overflow:hidden`
    : "width:100%;min-height:100%;box-sizing:border-box";
  const defaults =
    ":where([data-epub-body]){margin:0;padding:1em;color:#111;background:#fff;overflow-wrap:break-word}:where([data-epub-scope] img,[data-epub-scope] video,[data-epub-scope] svg){max-width:100%}:where([data-epub-scope] img,[data-epub-scope] video){height:auto}";
  const geometry = size
    ? `[data-epub-html],[data-epub-body]{margin:0;padding:0;width:${size.width}px;height:${size.height}px;overflow:hidden}[data-epub-body]{position:relative}`
    : "";
  return `<style>${defaults}${css}${geometry}</style><div data-epub-scope style="${fixed}"><div data-epub-html${html}><div data-epub-body${attributes}>${body}</div></div></div>`;
}

async function renderSvgChapter(
  chapter: EbookChapter,
  broker: AssetBroker,
  activity: LayoutActivity,
): Promise<{ body: string; size: { width: number; height: number } | undefined }> {
  broker.want(chapter.path, "image");
  await broker.prepare();
  requireLayoutActive(activity);
  const url = broker.get(chapter.path, "image");
  if (!url) refuse("EPUB_LAYOUT_ASSET", "This picture chapter could not be shown safely.");
  return {
    body: `<img src="${url}" alt="" style="display:block;width:100%;height:auto">`,
    size: broker.imageSize(chapter.path),
  };
}

/**
 * Compose one chapter for the inert frame. Two passes: the first learns which package assets the
 * markup and stylesheets ask for, they are admitted under the budgets, and the second pass embeds
 * exactly what was admitted. Nothing is fetched; everything else stays inert and is counted.
 */
export async function renderChapterLayout(
  publication: EbookPackage,
  chapter: EbookChapter,
  cache: AssetCache,
  activity: LayoutActivity = {},
): Promise<LayoutDocument> {
  requireLayoutActive(activity);
  const broker = new AssetBroker(publication, cache, activity);
  const unsupported: Counter = {};
  const removed: Counter = {};
  const source = await chapter.source();
  requireLayoutActive(activity);
  if (chapter.mediaType === "image/svg+xml") {
    const picture = await renderSvgChapter(chapter, broker, activity);
    const size = chapter.rendition === "pre-paginated" ? clampViewport(picture.size) : undefined;
    const rendition = size ? chapter.rendition : "reflowable";
    if (chapter.rendition === "pre-paginated" && !size) bump(unsupported, "fixed-layout-size");
    return {
      body: surfaceBody(picture.body, "", "", "", size),
      srcdoc: assemble({
        body: picture.body,
        htmlAttributes: "",
        bodyAttributes: "",
        css: "",
        rendition,
        size,
      }),
      rendition,
      size,
      unsupported,
      removed,
      denied: broker.denied,
      styled: false,
    };
  }
  const cssOptions = (): CssOptions => ({
    resolve: cssResolver(broker, publication, chapter.path),
  });
  const first = await sanitizeXhtml(
    source,
    markupAssets(broker, publication, chapter.path, cssOptions()),
    activity,
  );
  const sheets = await loadSheets(
    publication,
    chapter.path,
    first.styleSheets,
    unsupported,
    activity,
  );
  requireLayoutActive(activity);
  const scratch = { unsupported: {}, removed: {} };
  for (const sheet of sheets) cssFor(broker, publication, sheet.path, scratch)(sheet.text);
  for (const inline of first.inlineStyles)
    cssFor(broker, publication, chapter.path, scratch)(inline);
  await broker.prepare();
  requireLayoutActive(activity);
  const result = await sanitizeXhtml(
    source,
    markupAssets(broker, publication, chapter.path, cssOptions(), true),
    activity,
  );
  for (const [key, count] of Object.entries(result.unsupported)) bump(unsupported, key, count);
  for (const [key, count] of Object.entries(result.removed)) bump(removed, key, count);
  const losses = { unsupported, removed };
  const css = [
    ...sheets.map((sheet) => cssFor(broker, publication, sheet.path, losses)(sheet.text)),
    ...result.inlineStyles.map((text) => cssFor(broker, publication, chapter.path, losses)(text)),
  ].join("\n");
  requireLayoutActive(activity);
  const surfaceCss = [
    ...sheets.map(
      (sheet) =>
        sanitizeCss(sheet.text, {
          resolve: cssResolver(broker, publication, sheet.path),
          selector: publicationSelector,
          maxBytes: LAYOUT_LIMITS.css.total * 8,
        }).css,
    ),
    ...result.inlineStyles.map(
      (text) =>
        sanitizeCss(text, {
          resolve: cssResolver(broker, publication, chapter.path),
          selector: publicationSelector,
          maxBytes: LAYOUT_LIMITS.css.total * 8,
        }).css,
    ),
  ].join("\n");
  const size = clampViewport(result.viewport);
  if (chapter.rendition === "pre-paginated" && !size) bump(unsupported, "fixed-layout-size");
  const srcdoc = assemble({
    body: result.body,
    htmlAttributes: result.htmlAttributes,
    bodyAttributes: result.bodyAttributes,
    css: finalOfflineCss(css),
    size,
    rendition: chapter.rendition,
  });
  if (srcdoc.length > LAYOUT_LIMITS.html)
    refuse("EPUB_LAYOUT_LIMIT", "This chapter's layout exceeds the display limit.");
  const body = surfaceBody(
    result.body,
    result.htmlAttributes,
    result.bodyAttributes,
    finalOfflineCss(surfaceCss),
    chapter.rendition === "pre-paginated" ? size : undefined,
  );
  if (body.length > LAYOUT_LIMITS.html)
    refuse("EPUB_LAYOUT_LIMIT", "This chapter’s layout exceeds the display limit.");
  requireLayoutActive(activity);
  return {
    body,
    srcdoc,
    rendition: size ? chapter.rendition : "reflowable",
    size,
    unsupported,
    removed,
    denied: broker.denied,
    styled: sheets.length > 0 || result.inlineStyles.length > 0,
  };
}

/** Visual losses in a chapter; any loss means the layout is only partly shown. */
export const lossCount = (doc: Pick<LayoutDocument, "unsupported">) =>
  Object.values(doc.unsupported).reduce((sum, n) => sum + n, 0);

// ---- Per-publication cache -------------------------------------------------------------------

interface PublicationCache {
  assets: AssetCache;
  chapters: Map<string, Promise<LayoutDocument>>;
  sizes: Map<string, number>;
  owners: Map<string, LayoutActivity>;
  ready: Set<string>;
  disposed: boolean;
}
const caches = new WeakMap<EbookPackage, PublicationCache>();

function cacheFor(publication: EbookPackage): PublicationCache {
  let cache = caches.get(publication);
  if (!cache) {
    cache = {
      assets: new AssetCache(),
      chapters: new Map(),
      sizes: new Map(),
      owners: new Map(),
      ready: new Set(),
      disposed: false,
    };
    caches.set(publication, cache);
  }
  return cache;
}

function trim(cache: PublicationCache) {
  const total = () => [...cache.sizes.values()].reduce((sum, n) => sum + n, 0);
  for (const key of cache.chapters.keys()) {
    if (cache.chapters.size <= LAYOUT_LIMITS.cache.chapters && total() <= LAYOUT_LIMITS.cache.bytes)
      break;
    if (cache.chapters.size === 1) break;
    cache.chapters.delete(key);
    cache.sizes.delete(key);
    cache.owners.delete(key);
    cache.ready.delete(key);
  }
}

/**
 * Layout for a chapter, kept for the lifetime of the opened publication so switching chapters or
 * modes does not re-read the archive. Failures are not cached, so a retry runs again.
 */
export function layoutChapter(
  model: EbookModel,
  chapter: EbookChapter,
  activity: LayoutActivity = DEFAULT_ACTIVITY,
): Promise<LayoutDocument> {
  try {
    requireLayoutActive(activity);
  } catch (error) {
    return Promise.reject(error);
  }
  const cache = cacheFor(model.publication);
  const hit = cache.chapters.get(chapter.path);
  if (hit && (cache.ready.has(chapter.path) || cache.owners.get(chapter.path) === activity)) {
    cache.chapters.delete(chapter.path);
    cache.chapters.set(chapter.path, hit);
    return hit;
  }
  const gate: LayoutActivity = {
    signal: activity.signal,
    isActive: () => !cache.disposed && activity.isActive?.() !== false,
  };
  const pending = renderChapterLayout(model.publication, chapter, cache.assets, gate)
    .then((doc) => {
      requireLayoutActive(gate);
      if (!cache.disposed && cache.chapters.get(chapter.path) === pending) {
        cache.ready.add(chapter.path);
        cache.sizes.set(chapter.path, doc.srcdoc.length + doc.body.length);
        trim(cache);
      }
      return doc;
    })
    .catch((error: unknown) => {
      if (cache.chapters.get(chapter.path) === pending) {
        cache.chapters.delete(chapter.path);
        cache.sizes.delete(chapter.path);
        cache.owners.delete(chapter.path);
        cache.ready.delete(chapter.path);
      }
      throw error;
    });
  cache.owners.set(chapter.path, activity);
  cache.ready.delete(chapter.path);
  cache.chapters.set(chapter.path, pending);
  return pending;
}

const DEFAULT_ACTIVITY: LayoutActivity = {};
/** Actual source/authority disposal, never temporary hiding or a presentation change. */
export function disposePublicationLayout(model: EbookModel): void {
  const cache = caches.get(model.publication);
  if (!cache) return;
  cache.disposed = true;
  cache.assets.clear();
  cache.chapters.clear();
  cache.sizes.clear();
  cache.owners.clear();
  cache.ready.clear();
  caches.delete(model.publication);
}
