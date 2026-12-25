// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export const MARKDOWN_COPY_TAG_ATTRIBUTE = "data-paseo-markdown-tag";
export const MARKDOWN_COPY_IGNORE_ATTRIBUTE = "data-paseo-markdown-ignore";
export const MARKDOWN_COPY_LIST_MARKER_ATTRIBUTE = "data-paseo-markdown-list-marker";
export const MARKDOWN_COPY_UNWRAP_ATTRIBUTE = "data-paseo-markdown-unwrap";
/** A link Amble recognized in the reply text, as opposed to one the Markdown wrote. */
export const MARKDOWN_COPY_RECOGNIZED_LINK_ATTRIBUTE = "data-paseo-markdown-recognized-link";
/** Preserves a link's Markdown title for selection copy while omitting native `title` tooltips. */
export const MARKDOWN_COPY_LINK_TITLE_ATTRIBUTE = "data-paseo-markdown-link-title";
export const MARKDOWN_COPY_LIST_START_ATTRIBUTE = "data-paseo-markdown-list-start";
export const MARKDOWN_COPY_LANGUAGE_ATTRIBUTE = "data-paseo-markdown-language";
export const MARKDOWN_COPY_FENCE_SOURCE_ATTRIBUTE = "data-paseo-markdown-fence-source";
export const MARKDOWN_COPY_ALIGN_ATTRIBUTE = "data-paseo-markdown-align";
export const MARKDOWN_COPY_SRC_ATTRIBUTE = "data-paseo-markdown-src";
export const MARKDOWN_COPY_ALT_ATTRIBUTE = "data-paseo-markdown-alt";
// Contains work by derrickzhde, Apache-2.0. Modified by Amble.
export const MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE = "data-paseo-markdown-math-source";
export const MARKDOWN_COPY_MATH_SOURCE_TEXT_ATTRIBUTE = "data-paseo-markdown-math-source-text";
export function markdownCopyMathFormulaDataSet(source: string) {
  return { paseoMarkdownMathSource: source } as const;
}
/** Set by the Markdown library's web admonition renderer on the box and on its generated title. */
export const MARKDOWN_ADMONITION_TYPE_ATTRIBUTE = "data-enrm-admonition-type";
export const MARKDOWN_ADMONITION_TITLE_ATTRIBUTE = "data-enrm-admonition-title";
/** Set by the Markdown library's web KaTeX renderer on rendered math elements. */
export const MARKDOWN_MATH_SOURCE_ATTRIBUTE = "data-math-source";
export const MARKDOWN_MATH_DISPLAY_ATTRIBUTE = "data-display";
export const KATEX_MATHML_SELECTOR = ".katex-mathml, annotation, annotation-xml";

/**
 * Trailing line breaks, with any indentation that followed the last one.
 *
 * Both ways of copying code strip these, for the same reason: pasting a trailing
 * newline into a terminal runs the last line. A fence body always ends in one, and
 * ends in several when the author left blank lines before the closing fence; a
 * selection picks one up whenever it overshoots the end of a rendered line.
 */
export const TRAILING_CODE_LINE_BREAKS = /(\r?\n[ \t]*)+$/;

export const markdownCopyDataSet = {
  blockquote: { paseoMarkdownTag: "blockquote" },
  br: { paseoMarkdownTag: "br" },
  code: { paseoMarkdownTag: "code" },
  h1: { paseoMarkdownTag: "h1" },
  h2: { paseoMarkdownTag: "h2" },
  h3: { paseoMarkdownTag: "h3" },
  h4: { paseoMarkdownTag: "h4" },
  h5: { paseoMarkdownTag: "h5" },
  h6: { paseoMarkdownTag: "h6" },
  hr: { paseoMarkdownTag: "hr" },
  ignore: { paseoMarkdownIgnore: "true" },
  li: { paseoMarkdownTag: "li" },
  listMarker: { paseoMarkdownIgnore: "true", paseoMarkdownListMarker: "true" },
  ol: { paseoMarkdownTag: "ol" },
  p: { paseoMarkdownTag: "p" },
  pre: { paseoMarkdownTag: "pre" },
  s: { paseoMarkdownTag: "s" },
  strong: { paseoMarkdownTag: "strong" },
  em: { paseoMarkdownTag: "em" },
  table: { paseoMarkdownTag: "table" },
  tbody: { paseoMarkdownTag: "tbody" },
  td: { paseoMarkdownTag: "td" },
  th: { paseoMarkdownTag: "th" },
  thead: { paseoMarkdownTag: "thead" },
  tr: { paseoMarkdownTag: "tr" },
  ul: { paseoMarkdownTag: "ul" },
  unwrap: { paseoMarkdownUnwrap: "true" },
} as const;

export type MarkdownCopyInlineTag = "br" | "code" | "em" | "s" | "strong";

export function markdownCopyOrderedListDataSet(start: unknown) {
  return {
    ...markdownCopyDataSet.ol,
    paseoMarkdownListStart: String(start ?? 1),
  } as const;
}

export function markdownCopyCodeBlockDataSet(language: string | null | undefined) {
  const fenceLanguage = language?.trim().split(/\s+/)[0];
  return {
    ...markdownCopyDataSet.pre,
    ...(fenceLanguage ? { paseoMarkdownLanguage: fenceLanguage } : {}),
  } as const;
}

/**
 * An image copies as the Markdown it came from. The rendered `img` points at a preview
 * URL for data and workspace images, and carries no alt text of its own.
 */
export function markdownCopyImageDataSet(source: string, alt: string | undefined) {
  return {
    paseoMarkdownTag: "img",
    paseoMarkdownSrc: source,
    ...(alt ? { paseoMarkdownAlt: alt } : {}),
  } as const;
}

export function markdownCopyTableCellDataSet(tag: "td" | "th", style: unknown) {
  const alignment =
    typeof style === "string"
      ? style.match(/(?:^|;)\s*text-align\s*:\s*(left|right|center)/i)?.[1]
      : null;
  return {
    ...markdownCopyDataSet[tag],
    ...(alignment ? { paseoMarkdownAlign: alignment.toLowerCase() } : {}),
  } as const;
}

export const MARKDOWN_COPY_IMAGE_SOURCES_ATTRIBUTE = "data-paseo-markdown-image-sources";
export function markdownCopyImageSourcesDataSet(sources: Record<string, string>) {
  return { paseoMarkdownImageSources: JSON.stringify(sources) };
}
