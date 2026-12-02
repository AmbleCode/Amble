import { DOCUMENT_RENDER_LIMITS } from "@/features/file-previews/office-preview/rendering/index";

const MiB = 1024 * 1024;

/**
 * Hard bounds for rendering a publication's own layout. Every number here caps data taken from
 * the EPUB package; none of it ever comes from the network. A chapter that would exceed one of
 * these is refused or loses the offending asset (and reports it), never silently truncated.
 */
export const LAYOUT_LIMITS = {
  /** XHTML or SVG source of one chapter (same as the reading view's bound). */
  chapterBytes: 1 * MiB,
  nodes: 40_000,
  depth: 128,
  /** Visible text characters kept while sanitizing (same bound as the reading view). */
  text: 512 * 1024,
  css: {
    member: 512 * 1024,
    /** All stylesheets of one chapter, after imports. */
    total: 1 * MiB,
    sheets: 8,
    importDepth: 3,
    rules: 20_000,
    declarations: 500,
    selector: 2000,
  },
  images: {
    count: Math.min(60, DOCUMENT_RENDER_LIMITS.images),
    member: 4 * MiB,
    /** Raw image bytes embedded in one chapter. */
    total: 8 * MiB,
    /** width x height x frames of one image; side length and frame count are the shared guard's. */
    animatedPixels: 32_000_000,
    /** Sum of width x height x frames over one chapter (the shared document-render bound). */
    totalPixels: DOCUMENT_RENDER_LIMITS.imagePixels,
  },
  svg: { member: 512 * 1024, nodes: 5000, depth: 64, nestedImages: 12 },
  fonts: { count: 12, member: 3 * MiB, total: 4 * MiB },
  media: { count: 6, member: 8 * MiB, total: 8 * MiB },
  /** Images + fonts + media embedded into one chapter document. */
  assetsTotal: 14 * MiB,
  /** The final srcdoc (base64 expands assets by one third); the shared document-render bound. */
  html: DOCUMENT_RENDER_LIMITS.html,
  /** Accepted fixed-layout viewport sides. */
  viewport: { min: 100, max: 4000 },
  cache: { chapters: 4, bytes: 48 * MiB },
} as const;
