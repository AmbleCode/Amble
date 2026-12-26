// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import {
  createCodeClipboardContent,
  createSelectionClipboardContent,
  type MarkdownClipboardContent,
} from "@/utils/rich-clipboard";
import {
  KATEX_MATHML_SELECTOR,
  MARKDOWN_ADMONITION_TITLE_ATTRIBUTE,
  MARKDOWN_ADMONITION_TYPE_ATTRIBUTE,
  MARKDOWN_COPY_IMAGE_SOURCES_ATTRIBUTE,
  MARKDOWN_COPY_ALIGN_ATTRIBUTE,
  MARKDOWN_COPY_ALT_ATTRIBUTE,
  MARKDOWN_COPY_FENCE_SOURCE_ATTRIBUTE,
  MARKDOWN_COPY_IGNORE_ATTRIBUTE,
  MARKDOWN_COPY_LANGUAGE_ATTRIBUTE,
  MARKDOWN_COPY_LIST_MARKER_ATTRIBUTE,
  MARKDOWN_COPY_LIST_START_ATTRIBUTE,
  MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE,
  MARKDOWN_COPY_MATH_SOURCE_TEXT_ATTRIBUTE,
  MARKDOWN_COPY_LINK_TITLE_ATTRIBUTE,
  MARKDOWN_COPY_SRC_ATTRIBUTE,
  MARKDOWN_COPY_TAG_ATTRIBUTE,
  MARKDOWN_COPY_RECOGNIZED_LINK_ATTRIBUTE,
  MARKDOWN_COPY_UNWRAP_ATTRIBUTE,
  MARKDOWN_MATH_DISPLAY_ATTRIBUTE,
  MARKDOWN_MATH_SOURCE_ATTRIBUTE,
  TRAILING_CODE_LINE_BREAKS,
} from "./markup";

const ASSISTANT_MESSAGE_SELECTOR = '[data-testid="assistant-message"]';
const ASSISTANT_COPY_SURFACE_SELECTOR = '[data-assistant-selection-copy-surface="true"]';
const MESSAGE_ROW_SELECTOR = "[data-message-id]";
const CHAT_SCROLL_SELECTOR = '[data-testid="agent-chat-scroll"]';
const CODE_BLOCK_SELECTOR = `pre, [${MARKDOWN_COPY_TAG_ATTRIBUTE}="pre"]`;
const CODE_REGION_SELECTOR = `${CODE_BLOCK_SELECTOR}, code, [${MARKDOWN_COPY_TAG_ATTRIBUTE}="code"]`;
const IMAGE_FRAME_SELECTOR = `img, [${MARKDOWN_COPY_TAG_ATTRIBUTE}="img"]`;

const SEMANTIC_TAGS =
  "p,blockquote,br,code,pre,h1,h2,h3,h4,h5,h6,hr,img,li,ol,ul,strong,em,s,del,table,thead,tbody,tr,th,td";
function semanticTag(element: Element): string | null {
  return (
    element.getAttribute(MARKDOWN_COPY_TAG_ATTRIBUTE) ??
    (element.matches(SEMANTIC_TAGS) ? element.tagName.toLowerCase() : null)
  );
}
function copySemanticAttributes(original: Element, copy: Element): void {
  const tag = semanticTag(original);
  if (!tag || original.hasAttribute(MARKDOWN_COPY_TAG_ATTRIBUTE)) return;
  copy.setAttribute(MARKDOWN_COPY_TAG_ATTRIBUTE, tag);
  if (tag === "ol")
    copy.setAttribute(MARKDOWN_COPY_LIST_START_ATTRIBUTE, original.getAttribute("start") ?? "1");
  if (tag === "img") {
    const url = original.getAttribute("src") ?? "";
    const encodedSources = original
      .closest(`[${MARKDOWN_COPY_IMAGE_SOURCES_ATTRIBUTE}]`)
      ?.getAttribute(MARKDOWN_COPY_IMAGE_SOURCES_ATTRIBUTE);
    const sources: Record<string, string> = encodedSources ? JSON.parse(encodedSources) : {};
    copy.setAttribute(MARKDOWN_COPY_SRC_ATTRIBUTE, sources[url] ?? url);
    copy.setAttribute(MARKDOWN_COPY_ALT_ATTRIBUTE, original.getAttribute("alt") ?? "");
  }
  if (tag === "td" || tag === "th") {
    const align = (original as HTMLElement).style.textAlign;
    if (align) copy.setAttribute(MARKDOWN_COPY_ALIGN_ATTRIBUTE, align);
  }
}
const MATH_FORMULA_SELECTOR = `[${MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE}]`;

interface MathTokenSink {
  prefix: string;
  sources: Array<{ token: string; html: string }>;
}
let richMathSink: MathTokenSink | null = null;

function literalMathHtml(source: string): string {
  const literal = document.createElement("span");
  literal.style.whiteSpace = "pre-wrap";
  literal.textContent = source;
  return literal.outerHTML;
}

function createTurndown(flavor: "markdown" | "plain"): TurndownService {
  const turndown = new TurndownService({
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "_",
    strongDelimiter: "**",
  });
  // Contains work by derrickzhde, Apache-2.0. Modified by Amble.
  turndown.addRule("mathFormulaCopy", {
    filter: (node) => node.getAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE) !== null,
    replacement: (_content, node) => node.getAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE) ?? "",
  });
  turndown.use(gfm);
  // text/plain still carries tables as GFM syntax, so a cell's pipe stays escaped there.
  // A row is one line, so a cell's line break goes back to `<br>`.
  turndown.addRule("escapedGfmTableCell", {
    filter: ["th", "td"],
    replacement: (content, node) => {
      const index = node.parentNode ? Array.from(node.parentNode.childNodes).indexOf(node) : 0;
      const prefix = index === 0 ? "| " : " ";
      return `${prefix}${content.replace(/\|/g, "\\|").replace(/ *\n/g, "<br>")} |`;
    },
  });
  // A link Amble recognized pastes as the text the reply showed. Rich paste keeps it as a
  // link when it points to a web page, such as a forge reference.
  turndown.addRule("recognizedLink", {
    filter: (node) =>
      node.nodeName === "A" &&
      node.hasAttribute(MARKDOWN_COPY_RECOGNIZED_LINK_ATTRIBUTE) &&
      (flavor === "plain" || !isWebUrl(node.getAttribute("href") ?? "")),
    replacement: (content) => content,
  });
  if (flavor === "markdown") {
    // Turndown leaves `<` unescaped, so displayed text such as `<http://localhost>`
    // would render back into text/html as an autolink.
    const escapeMarkdown = turndown.escape.bind(turndown);
    turndown.escape = (text) => escapeMarkdown(text).replace(/</g, "\\<");
  } else {
    turndown.escape = (text) => text;
  }
  // An admonition copies as its `> [!TYPE]` source.
  turndown.addRule("admonition", {
    filter: (node) => node.hasAttribute(MARKDOWN_ADMONITION_TYPE_ATTRIBUTE),
    replacement: (content, node) => {
      const type = (node as Element)
        .getAttribute(MARKDOWN_ADMONITION_TYPE_ATTRIBUTE)!
        .toUpperCase();
      const body = content.replace(/^\n+|\n+$/g, "");
      return `\n\n${`[!${type}]\n${body}`.replace(/^/gm, "> ")}\n\n`;
    },
  });
  // Rendered math copies back as `$tex$` (inline) or `$$\ntex\n$$` (block).
  turndown.addRule("mathSource", {
    filter: (node) => node.hasAttribute(MARKDOWN_MATH_SOURCE_ATTRIBUTE),
    replacement: (_content, node) => {
      const element = node as Element;
      const source = element.getAttribute(MARKDOWN_MATH_SOURCE_ATTRIBUTE) ?? "";
      const isBlock = element.getAttribute(MARKDOWN_MATH_DISPLAY_ATTRIBUTE) === "block";
      // The clipboard Markdown renderer keeps math spans verbatim, so escaping would show up as
      // literal backslashes in the pasted formula.
      let formatted = source;
      // Rich paste renders this Markdown again. Hand out an opaque token so that second parse
      // never sees the TeX, and put the literal source back into the HTML afterwards.
      const sink = flavor === "markdown" ? richMathSink : null;
      if (sink) {
        const token = `${sink.prefix}N${sink.sources.length}END`;
        sink.sources.push({ token, html: literalMathHtml(source) });
        formatted = token;
      }
      return isBlock ? `\n\n${formatted}\n\n` : formatted;
    },
  });
  turndown.addRule("gfmStrikethrough", {
    filter: ["del", "s"],
    replacement: (content) => `~~${content}~~`,
  });
  turndown.addRule("compactListItem", {
    filter: "li",
    replacement: (content, node, options) => {
      const item = content
        .replace(/^\n+/, "")
        .replace(/\n+$/, "\n")
        // Every non-empty line, so indented code lines stay inside the item.
        .replace(/\n(?=[^\n])/g, "\n    ");
      const parent = node.parentElement;
      if (parent?.nodeName !== "OL") {
        return `${options.bulletListMarker} ${item}\n`;
      }
      return `${node.getAttribute("value")}. ${item}\n`;
    },
  });
  return turndown;
}

function isWebUrl(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

const markdownTurndown = createTurndown("markdown");
const plainTurndown = createTurndown("plain");

/**
 * A fence rendered as something other than its code, such as a Mermaid diagram, carries
 * its source in an attribute. Put the code block back so the fence is what gets copied.
 */
function restoreFenceSources(container: Element): void {
  for (const region of container.querySelectorAll(`[${MARKDOWN_COPY_FENCE_SOURCE_ATTRIBUTE}]`)) {
    const source = region.getAttribute(MARKDOWN_COPY_FENCE_SOURCE_ATTRIBUTE);
    if (source === null) continue;
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    const language = region.getAttribute(MARKDOWN_COPY_LANGUAGE_ATTRIBUTE);
    if (language) code.className = `language-${language}`;
    code.textContent = source;
    pre.append(code);
    region.replaceWith(pre);
  }
}

/**
 * Clipboard payload for everything inside `element`, without the element's own syntax:
 * a quote's body carries no `>` prefix. Null when there is nothing to copy.
 */
export function createElementClipboardContent(element: Element): MarkdownClipboardContent | null {
  const container = document.createElement("div");
  container.append(...Array.from(element.childNodes, (child) => child.cloneNode(true)));
  const originals = element.querySelectorAll("*");
  const copies = container.querySelectorAll("*");
  originals.forEach((original, index) => copySemanticAttributes(original, copies[index]!));
  restoreFenceSources(container);
  restoreAdmonitions(container);
  restoreMarkdownElements(container);
  return clipboardContentFromMarkup(container);
}

function clipboardContentFromMarkup(container: HTMLElement): MarkdownClipboardContent | null {
  const markdown = markdownTurndown.turndown(container).trim();
  if (!markdown) {
    return null;
  }
  // text/plain carries unescaped Markdown: a plain target shows backslashes literally.
  // text/html is rendered from escaped Markdown, so literal Markdown characters stay
  // literal in a rich target.
  const plainText = plainTurndown.turndown(container).trim();
  const content = createSelectionClipboardContent(markdown, plainText);
  return { ...content, html: flattenClipboardListMarkup(content.html) };
}

export function createAssistantSelectionClipboardContent(
  selection: Selection | null,
): MarkdownClipboardContent | null {
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) {
    return null;
  }

  const range = startAfterImageFrame(selection.getRangeAt(0));
  const startMessage = closestAssistantMessage(range.startContainer);
  const endMessage = closestAssistantMessage(range.endContainer);
  if (!startMessage || !endMessage) {
    return null;
  }

  const messages = selectedAssistantMessages(range, startMessage, endMessage);
  if (!messages) {
    return null;
  }
  const parts = messages
    .map((message) => ({ message, range: clampRangeToMessage(range, message) }))
    .filter((part) => selectsContent(part.range));
  if (parts.length === 1) {
    const partialCode = createPartialCodeContent(range, parts[0]!.message);
    if (partialCode) return partialCode;
  }
  const mathSources: Array<{ token: string; html: string }> = [];
  const serialized = parts.map((part) =>
    serializeMessageSelection(part.range, part.message, mathSources),
  );
  // text/plain carries unescaped Markdown: a plain target shows backslashes literally.
  // text/html is rendered from escaped Markdown, so literal Markdown characters stay
  // literal in a rich target.
  const markdown = serialized
    .map((part) => part.plain)
    .filter(Boolean)
    .join("\n\n");
  if (!markdown) {
    return null;
  }
  const richMarkdown = serialized
    .map((part) => part.richMarkdown)
    .filter(Boolean)
    .join("\n\n");
  const content = createSelectionClipboardContent(richMarkdown, markdown);
  let html = content.html;
  for (const source of mathSources) html = html.replaceAll(source.token, () => source.html);
  return { ...content, html: flattenClipboardListMarkup(html) };
}

function selectedAssistantMessages(
  range: Range,
  startMessage: Element,
  endMessage: Element,
): Element[] | null {
  if (startMessage === endMessage) {
    return [startMessage];
  }
  const startId = startMessage.closest<HTMLElement>(MESSAGE_ROW_SELECTOR)?.dataset.messageId;
  const endId = endMessage.closest<HTMLElement>(MESSAGE_ROW_SELECTOR)?.dataset.messageId;
  const sameMessage = Boolean(startId && startId === endId);
  // Cross-message partial code retains the browser's literal whitespace path.
  if (
    !sameMessage &&
    (closestCodeRegion(range.startContainer, startMessage) ||
      closestCodeRegion(range.endContainer, endMessage))
  )
    return null;
  const surface =
    startMessage.closest(ASSISTANT_COPY_SURFACE_SELECTOR) ??
    (sameMessage ? startMessage.closest(CHAT_SCROLL_SELECTOR) : null);
  if (!surface || !surface.contains(endMessage)) {
    return null;
  }
  // A mixed selection (for example, an assistant reply across a user prompt or a
  // tool card) belongs to the browser's native copy path. Silently dropping the
  // selected non-assistant text would make the clipboard disagree with the highlight.
  const outsideAssistant = range.cloneContents();
  for (const message of outsideAssistant.querySelectorAll(ASSISTANT_MESSAGE_SELECTOR)) {
    message.remove();
  }
  if (outsideAssistant.textContent?.trim()) {
    return null;
  }
  const messages = Array.from(surface.querySelectorAll(ASSISTANT_MESSAGE_SELECTOR)).filter(
    (message) => range.intersectsNode(message),
  );
  return messages[0] === startMessage && messages.at(-1) === endMessage ? messages : null;
}

function clampRangeToMessage(range: Range, message: Element): Range {
  const clipped = range.cloneRange();
  if (!message.contains(range.startContainer)) {
    clipped.setStart(message, 0);
  }
  if (!message.contains(range.endContainer)) {
    clipped.setEnd(message, message.childNodes.length);
  }
  return clipped;
}

function serializeMessageSelection(
  range: Range,
  message: Element,
  mathSources: Array<{ token: string; html: string }>,
) {
  const container = document.createElement("div");
  container.append(cloneMarkdownSelection(range, message));
  restoreMarkdownElements(container);
  const plain = plainTurndown.turndown(container).trim();
  // Keep literal TeX out of the second Markdown parse. An unfinished delimiter,
  // backslash, dollar or Markdown punctuation must survive in both MIME types.
  // Selection-local opaque tokens cannot introduce HTML; values are DOM-escaped.
  const prefix = `LYREMATH${crypto.randomUUID().replaceAll("-", "")}`;
  container.querySelectorAll(MATH_FORMULA_SELECTOR).forEach((formula) => {
    const token = `${prefix}N${mathSources.length}END`;
    mathSources.push({
      token,
      html: literalMathHtml(formula.getAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE) ?? ""),
    });
    formula.setAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE, token);
  });
  richMathSink = { prefix, sources: mathSources };
  try {
    return { plain, richMarkdown: markdownTurndown.turndown(container).trim() };
  } finally {
    richMathSink = null;
  }
}

/**
 * A drag that starts in the gap below an image anchors at the start of the image's
 * rendered internals, ahead of the hidden `img`, while only the text after it is
 * highlighted. Pressing on the image itself opens it instead of starting a selection,
 * so a selection that starts inside an image, before any of its text, and ends past it
 * starts after the image. A failed image shows its error as text, and a selection
 * starting in that text keeps the image.
 */
function startAfterImageFrame(range: Range): Range {
  const start =
    range.startContainer instanceof Element
      ? range.startContainer
      : range.startContainer.parentElement;
  const frame = start?.closest(IMAGE_FRAME_SELECTOR);
  if (!frame || frame.contains(range.endContainer)) {
    return range;
  }
  const insideFrame = range.cloneRange();
  insideFrame.setEnd(frame, frame.childNodes.length);
  if (insideFrame.toString()) {
    return range;
  }
  const afterFrame = range.cloneRange();
  afterFrame.setStartAfter(frame);
  return afterFrame;
}

/**
 * Partly-selected code copies as the code itself, never through Turndown.
 *
 * `removeUnselectedSemantics` strips the `pre`/`code` tags from a partial selection,
 * which is right for the Markdown syntax but leaves the code being serialized as
 * prose: Turndown collapses the indentation and the line breaks, and escapes
 * Markdown-significant characters inside it. Two selected lines arrive as one.
 *
 * A selection contained inside code always copies as code, even when it contains every
 * character. A selection that crosses the code boundary stays on the Markdown path so
 * a complete block retains its fence. Crossing means selecting content outside the code:
 * a drag that starts or ends in the gap beside a block anchors at the edge of the
 * neighbouring block, which selects nothing there.
 */
function createPartialCodeContent(range: Range, message: Element): MarkdownClipboardContent | null {
  const region = selectedCodeRegion(range, message);
  if (!region) {
    return null;
  }

  const codeRange = range.cloneRange();
  const bounds = document.createRange();
  bounds.selectNodeContents(region.closest(CODE_BLOCK_SELECTOR) ?? region);
  if (codeRange.compareBoundaryPoints(Range.START_TO_START, bounds) < 0)
    codeRange.setStart(bounds.startContainer, bounds.startOffset);
  if (codeRange.compareBoundaryPoints(Range.END_TO_END, bounds) > 0)
    codeRange.setEnd(bounds.endContainer, bounds.endOffset);
  const code = selectedCodeText(codeRange);
  if (!code) {
    return null;
  }

  // `closest` stops at the inner `code` span, but the fence language lives on the
  // outer `pre` wrapper.
  const fence = region.closest(CODE_BLOCK_SELECTOR);

  // Only multi-line code earns markup in the html half, and only because HTML would
  // otherwise collapse the newlines. A single line stays undecorated, like every
  // other partial selection.
  const block = Boolean(fence) && code.includes("\n");
  return createCodeClipboardContent(code, {
    language: fence?.getAttribute(MARKDOWN_COPY_LANGUAGE_ATTRIBUTE),
    block,
  });
}

function selectedCodeRegion(range: Range, message: Element): Element | null {
  const edgeRegions = [range.startContainer, range.endContainer].map((node) =>
    closestCodeRegion(node, message),
  );
  return (
    edgeRegions.find(
      // Measure against the whole block, so its own hover Copy button is not outside it.
      (edge) => edge && selectsNothingOutside(range, edge.closest(CODE_BLOCK_SELECTOR) ?? edge),
    ) ?? null
  );
}

function closestCodeRegion(node: Node, message: Element): Element | null {
  const element = node instanceof Element ? node : node.parentElement;
  const region = element?.closest(CODE_REGION_SELECTOR) ?? null;
  if (!region || !message.contains(region)) {
    return null;
  }
  // A selection sitting entirely inside the block's own hover Copy button is not
  // code. `cloneContents` of a single text node drops the ignore marker with the
  // element that carried it, so this has to be asked of the live DOM.
  return element?.closest(`[${MARKDOWN_COPY_IGNORE_ATTRIBUTE}]`) ? null : region;
}

function selectedCodeText(range: Range): string {
  const fragment = range.cloneContents();
  // The hover Copy button lives inside the `pre`, so a selection that reaches the
  // end of the block sweeps it up too.
  for (const ignored of fragment.querySelectorAll(`[${MARKDOWN_COPY_IGNORE_ATTRIBUTE}]`)) {
    ignored.remove();
  }
  // Deliberately untrimmed — leading indentation is part of the code. Trailing line
  // breaks are the exception: newlines are their own text nodes between rendered
  // lines, so a selection that overshoots the end of a line sweeps one in.
  return (fragment.textContent ?? "").replace(TRAILING_CODE_LINE_BREAKS, "");
}

function flattenClipboardListMarkup(html: string): string {
  const container = document.createElement("div");
  container.innerHTML = html;

  const lists = Array.from(container.querySelectorAll("ul, ol")).toReversed();
  for (const list of lists) {
    const replacement = document.createDocumentFragment();
    const items = Array.from(list.children).filter((child) => child.tagName === "LI");
    const start = list.tagName === "OL" ? Number(list.getAttribute("start") ?? 1) : null;

    items.forEach((item, index) => {
      const line = document.createElement("div");
      line.append(start === null ? "- " : `${start + index}. `);
      const nestedLines: HTMLDivElement[] = [];
      let hasParagraph = false;
      for (const child of Array.from(item.childNodes)) {
        if (child instanceof HTMLDivElement) {
          nestedLines.push(child);
        } else if (child instanceof HTMLParagraphElement) {
          if (hasParagraph) {
            line.append(document.createElement("br"), document.createElement("br"));
          }
          line.append(...child.childNodes);
          hasParagraph = true;
        } else {
          line.append(child);
        }
      }
      replacement.append(line, ...nestedLines);
    });
    list.replaceWith(replacement);
  }

  return container.innerHTML;
}

function cloneMarkdownSelection(range: Range, message: Element): Node {
  const clonedMessage = message.cloneNode(true) as Element;
  const clonedRange = cloneRangeInto(range, message, clonedMessage);
  removeUnselectedSemantics(range, message, clonedMessage);
  removeUnselectedMathSources(range, message, clonedMessage);

  let selected: Node = clonedRange.cloneContents();
  let ancestor =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;

  while (ancestor && ancestor !== message) {
    if (shouldPreserveSemanticElement(range, ancestor)) {
      const wrapper = ancestor.cloneNode(false) as Element;
      copySemanticAttributes(ancestor, wrapper);
      normalizeOrderedListStart(wrapper, ancestor, range);
      wrapper.append(selected);
      selected = wrapper;
    }
    ancestor = ancestor.parentElement;
  }

  return selected;
}

function cloneRangeInto(range: Range, source: Element, clone: Element): Range {
  const clonedRange = document.createRange();
  clonedRange.setStart(
    nodeAtPath(clone, nodePath(source, range.startContainer)),
    range.startOffset,
  );
  clonedRange.setEnd(nodeAtPath(clone, nodePath(source, range.endContainer)), range.endOffset);
  return clonedRange;
}

function nodePath(root: Node, node: Node): number[] {
  const path: number[] = [];
  let current = node;
  while (current !== root) {
    const parent = current.parentNode;
    if (!parent) {
      throw new Error("Selection boundary is outside its assistant message");
    }
    path.unshift(Array.from(parent.childNodes).findIndex((child) => child === current));
    current = parent;
  }
  return path;
}

function nodeAtPath(root: Node, path: number[]): Node {
  let current = root;
  for (const index of path) {
    const child = current.childNodes[index];
    if (!child) {
      throw new Error("Cloned assistant message does not match the selection source");
    }
    current = child;
  }
  return current;
}

function removeUnselectedSemantics(range: Range, source: Element, clone: Element): void {
  const selector = `[${MARKDOWN_COPY_TAG_ATTRIBUTE}], [${MARKDOWN_MATH_SOURCE_ATTRIBUTE}], a, ${SEMANTIC_TAGS}`;
  const originals = Array.from(source.querySelectorAll(selector));
  const copies = Array.from(clone.querySelectorAll(selector));

  originals.forEach((original, index) => {
    const copy = copies[index];
    if (original.hasAttribute(MARKDOWN_MATH_SOURCE_ATTRIBUTE)) {
      if (copy && (!range.intersectsNode(original) || !hasSelectedAllContents(range, original))) {
        copy.removeAttribute(MARKDOWN_MATH_SOURCE_ATTRIBUTE);
        copy.removeAttribute(MARKDOWN_MATH_DISPLAY_ATTRIBUTE);
      }
      return;
    }
    if (copy) copySemanticAttributes(original, copy);
    if (!copy || shouldPreserveSemanticElement(range, original)) {
      if (copy) {
        normalizeOrderedListStart(copy, original, range);
      }
      return;
    }
    const tag = semanticTag(original);
    if (tag && isBlockBoundary(tag)) {
      copy.setAttribute(MARKDOWN_COPY_TAG_ATTRIBUTE, "p");
      return;
    }
    copy.removeAttribute(MARKDOWN_COPY_TAG_ATTRIBUTE);
    if (copy.matches(SEMANTIC_TAGS) || copy.tagName === "A") {
      copy.setAttribute(MARKDOWN_COPY_UNWRAP_ATTRIBUTE, "true");
    }
  });
}

function shouldPreserveSemanticElement(range: Range, element: Element): boolean {
  if (!range.intersectsNode(element)) {
    return false;
  }
  if (element.hasAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE))
    return shouldPreserveMathSource(range, element);
  if (element.hasAttribute(MARKDOWN_MATH_SOURCE_ATTRIBUTE)) {
    return hasSelectedAllContents(range, element);
  }
  const tag = semanticTag(element);
  // An image has no part to select, so touching it selects all of it.
  if (tag === "p" || tag === "img" || isTableStructure(tag)) {
    return true;
  }
  if (isCrossBoundaryCodeElement(range, element, tag)) {
    return true;
  }
  const isSelectableSemantic = tag !== null && tag !== "li" && tag !== "ol" && tag !== "ul";
  if (
    (isSelectableSemantic || element.tagName === "A") &&
    selectionStaysInsideElement(range, element)
  ) {
    return false;
  }
  if (tag === "ol" || tag === "ul") {
    const selectedItems = selectedListItems(element, range);
    return selectedItems.some(
      (item) => hasSelectedListMarker(range, item) || hasSelectedAllContents(range, item, true),
    );
  }
  if (tag === "li") return shouldPreserveListItem(range, element);
  return hasSelectedAllContents(range, element, false);
}

function shouldPreserveListItem(range: Range, element: Element): boolean {
  if (hasSelectedListMarker(range, element)) return true;
  // CSS list markers are outside text nodes. Starting inside a semantic item
  // excludes its marker even when all of the label's characters are selected.
  if (
    element.tagName === "LI" &&
    range.startContainer !== element &&
    element.contains(range.startContainer)
  )
    return false;
  return hasSelectedAllContents(range, element, true);
}

function shouldPreserveMathSource(range: Range, element: Element): boolean {
  if (element.getAttribute(MARKDOWN_COPY_MATH_SOURCE_TEXT_ATTRIBUTE) === "true") return true;
  // SVG/group/path opening or closing boundaries can clone empty shells with
  // attributes. Only selected literal SVG text or a complete geometry node
  // represents selected ink. A selected path still copies the formula atomically.
  if (clampRangeToMessage(range, element).toString()) return true;
  return Array.from(
    element.querySelectorAll("path,rect,line,circle,ellipse,polygon,polyline"),
  ).some((shape) => {
    const bounds = document.createRange();
    bounds.selectNode(shape);
    return (
      range.compareBoundaryPoints(Range.START_TO_START, bounds) <= 0 &&
      range.compareBoundaryPoints(Range.END_TO_END, bounds) >= 0
    );
  });
}

function removeUnselectedMathSources(range: Range, source: Element, clone: Element): void {
  const originals = Array.from(source.querySelectorAll(MATH_FORMULA_SELECTOR));
  const copies = Array.from(clone.querySelectorAll(MATH_FORMULA_SELECTOR));
  originals.forEach((original, index) => {
    if (!range.intersectsNode(original) || !shouldPreserveMathSource(range, original))
      copies[index]?.removeAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE);
  });
}

function isCrossBoundaryCodeElement(range: Range, element: Element, tag: string | null): boolean {
  const isCode = tag === "pre" || (tag === "code" && Boolean(element.closest(CODE_BLOCK_SELECTOR)));
  return isCode && !selectionStaysInsideElement(range, element);
}

function selectionStaysInsideElement(range: Range, element: Element): boolean {
  return (
    range.startContainer !== element &&
    range.endContainer !== element &&
    element.contains(range.startContainer) &&
    element.contains(range.endContainer)
  );
}

function selectedListItems(list: Element, range: Range): Element[] {
  return Array.from(list.children).filter(
    (child) =>
      semanticTag(child) === "li" &&
      (child.contains(range.startContainer) ||
        child.contains(range.endContainer) ||
        hasSelectedAllContents(range, child, true)),
  );
}

function hasSelectedListMarker(range: Range, item: Element): boolean {
  const marker = item.querySelector(`:scope > [${MARKDOWN_COPY_LIST_MARKER_ATTRIBUTE}]`);
  if (!marker) {
    return item.tagName === "LI" && range.startContainer === item && range.startOffset === 0;
  }

  const markerContents = document.createRange();
  markerContents.selectNodeContents(marker);
  const selectionEndsBeforeMarker =
    range.compareBoundaryPoints(Range.END_TO_START, markerContents) >= 0;
  const selectionStartsAfterMarker =
    range.compareBoundaryPoints(Range.START_TO_END, markerContents) <= 0;
  if (selectionEndsBeforeMarker || selectionStartsAfterMarker) {
    return false;
  }

  if (range.compareBoundaryPoints(Range.START_TO_START, markerContents) > 0) {
    markerContents.setStart(range.startContainer, range.startOffset);
  }
  if (range.compareBoundaryPoints(Range.END_TO_END, markerContents) < 0) {
    markerContents.setEnd(range.endContainer, range.endOffset);
  }
  return hasMarkdownContent(markerContents.cloneContents(), true);
}

function normalizeOrderedListStart(copy: Element, original: Element, range: Range): void {
  if (semanticTag(original) !== "ol") {
    return;
  }
  const firstSelectedItem = selectedListItems(original, range)[0];
  if (!firstSelectedItem) {
    return;
  }
  const items = Array.from(original.children).filter((child) => semanticTag(child) === "li");
  const omittedItems = items.indexOf(firstSelectedItem);
  const originalStart = Number(
    original.getAttribute(MARKDOWN_COPY_LIST_START_ATTRIBUTE) ??
      original.getAttribute("start") ??
      1,
  );
  copy.setAttribute(MARKDOWN_COPY_LIST_START_ATTRIBUTE, String(originalStart + omittedItems));
}

function hasSelectedAllContents(range: Range, element: Element, includeIgnored = false): boolean {
  const contents = document.createRange();
  contents.selectNodeContents(element);

  if (range.compareBoundaryPoints(Range.START_TO_START, contents) > 0) {
    const before = contents.cloneRange();
    before.setEnd(range.startContainer, range.startOffset);
    if (hasMarkdownContent(before.cloneContents(), includeIgnored)) {
      return false;
    }
  }
  if (range.compareBoundaryPoints(Range.END_TO_END, contents) < 0) {
    const after = contents.cloneRange();
    after.setStart(range.endContainer, range.endOffset);
    if (hasMarkdownContent(after.cloneContents(), includeIgnored)) {
      return false;
    }
  }
  return true;
}

function selectsContent(range: Range): boolean {
  const ancestor = range.commonAncestorContainer;
  const element = ancestor instanceof Element ? ancestor : ancestor.parentElement;
  return (
    hasMarkdownContent(range.cloneContents(), true) ||
    (!range.collapsed && element?.closest(MATH_FORMULA_SELECTOR) != null)
  );
}

function selectsNothingOutside(range: Range, element: Element): boolean {
  const contents = document.createRange();
  contents.selectNodeContents(element);

  if (range.compareBoundaryPoints(Range.START_TO_START, contents) < 0) {
    const before = range.cloneRange();
    before.setEnd(contents.startContainer, contents.startOffset);
    if (hasMarkdownContent(before.cloneContents(), true, true)) {
      return false;
    }
  }
  if (range.compareBoundaryPoints(Range.END_TO_END, contents) > 0) {
    const after = range.cloneRange();
    after.setStart(contents.endContainer, contents.endOffset);
    if (hasMarkdownContent(after.cloneContents(), true, true)) {
      return false;
    }
  }
  return true;
}

function hasMarkdownContent(
  fragment: DocumentFragment,
  includeIgnored: boolean,
  ignoreWhitespace = false,
): boolean {
  if (!includeIgnored) {
    for (const ignored of fragment.querySelectorAll(
      `[${MARKDOWN_COPY_IGNORE_ATTRIBUTE}], ${KATEX_MATHML_SELECTOR}`,
    )) {
      ignored.remove();
    }
  }
  if (ignoreWhitespace ? fragment.textContent?.trim() : fragment.textContent) {
    return true;
  }
  const visibleVoidSelector = ["br", "hr", "img"]
    .map((tag) => `[${MARKDOWN_COPY_TAG_ATTRIBUTE}="${tag}"]`)
    .concat("img", MATH_FORMULA_SELECTOR)
    .join(",");
  return Boolean(fragment.querySelector(visibleVoidSelector));
}

function isBlockBoundary(tag: string): boolean {
  return tag === "li" || tag === "blockquote" || tag === "pre" || /^h[1-6]$/.test(tag);
}

function isTableStructure(tag: string | null): boolean {
  return ["table", "thead", "tbody", "tr", "th", "td"].includes(tag ?? "");
}

function closestAssistantMessage(node: Node): Element | null {
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest(ASSISTANT_MESSAGE_SELECTOR) ?? null;
}

function restoreMathFormulaSources(container: HTMLElement): void {
  for (const element of Array.from(
    container.querySelectorAll(MATH_FORMULA_SELECTOR),
  ).toReversed()) {
    // A range ending at (frame, 0), or starting after its last child, clones an
    // empty wrapper. It touched the frame boundary without selecting the math.
    if (!element.hasChildNodes()) {
      element.removeAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE);
      continue;
    }
    if (element.getAttribute(MARKDOWN_COPY_MATH_SOURCE_TEXT_ATTRIBUTE) === "true") {
      // Visible fallback text keeps the selected extent, including partial TeX.
      // Bypass Markdown escaping without expanding it to the whole formula.
      element.setAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE, element.textContent ?? "");
    } else element.textContent = element.getAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE) ?? "";
  }
}

function restoreMathSources(container: HTMLElement): void {
  for (const math of container.querySelectorAll(`[${MARKDOWN_MATH_SOURCE_ATTRIBUTE}]`)) {
    const source = math.getAttribute(MARKDOWN_MATH_SOURCE_ATTRIBUTE);
    if (source !== null) {
      math.textContent = source;
    }
  }
}

function restoreLinkTitles(container: HTMLElement): void {
  for (const link of container.querySelectorAll(`a[${MARKDOWN_COPY_LINK_TITLE_ATTRIBUTE}]`)) {
    const title = link.getAttribute(MARKDOWN_COPY_LINK_TITLE_ATTRIBUTE);
    link.removeAttribute(MARKDOWN_COPY_LINK_TITLE_ATTRIBUTE);
    if (title !== null && !link.hasAttribute("title")) {
      link.setAttribute("title", title);
    }
  }
}

function restoreMarkdownElements(container: HTMLElement): void {
  restoreMathFormulaSources(container);
  for (const ignored of container.querySelectorAll(
    `[${MARKDOWN_COPY_IGNORE_ATTRIBUTE}], ${KATEX_MATHML_SELECTOR}`,
  )) {
    ignored.remove();
  }

  const marked = Array.from(container.querySelectorAll(`[${MARKDOWN_COPY_TAG_ATTRIBUTE}]`));
  for (const element of marked.toReversed()) {
    const tagName = element.getAttribute(MARKDOWN_COPY_TAG_ATTRIBUTE);
    if (!tagName) {
      continue;
    }
    const semanticElement = document.createElement(tagName);
    if (tagName !== "br" && tagName !== "img") {
      semanticElement.append(...element.childNodes);
    }
    if (tagName === "img") {
      semanticElement.setAttribute("src", element.getAttribute(MARKDOWN_COPY_SRC_ATTRIBUTE) ?? "");
      semanticElement.setAttribute("alt", element.getAttribute(MARKDOWN_COPY_ALT_ATTRIBUTE) ?? "");
    }
    if (tagName === "ol") {
      const start = element.getAttribute(MARKDOWN_COPY_LIST_START_ATTRIBUTE);
      if (start) {
        semanticElement.setAttribute("start", start);
      }
      numberOrderedListItems(semanticElement, Number(start ?? 1));
    }
    if (tagName === "pre") {
      const language = element.getAttribute(MARKDOWN_COPY_LANGUAGE_ATTRIBUTE);
      const code = semanticElement.querySelector(":scope > code");
      if (language && code) {
        code.className = `language-${language}`;
      }
    }
    if (tagName === "th" || tagName === "td") {
      const alignment = element.getAttribute(MARKDOWN_COPY_ALIGN_ATTRIBUTE);
      if (alignment) {
        semanticElement.setAttribute("align", alignment);
      }
    }
    element.replaceWith(semanticElement);
  }

  unwrapIncompleteTables(container);

  const generatedLinks = Array.from(
    container.querySelectorAll(`[${MARKDOWN_COPY_UNWRAP_ATTRIBUTE}]`),
  );
  for (const element of generatedLinks.toReversed()) {
    element.replaceWith(...element.childNodes);
  }

  restoreMathSources(container);
  restoreLinkTitles(container);

  const presentational = Array.from(
    container.querySelectorAll(
      `div:not(${MATH_FORMULA_SELECTOR}), span:not(${MATH_FORMULA_SELECTOR}):not([${MARKDOWN_MATH_SOURCE_ATTRIBUTE}])`,
    ),
  );
  for (const element of presentational.toReversed()) {
    element.replaceWith(...element.childNodes);
  }
  // Turndown escapes line-start Markdown per text node, so text split by an unwrapped
  // element, such as `#` and ` for`, has to be one node to keep `# for` literal.
  container.normalize();
}

/**
 * Assign item numbers before passing the DOM to Turndown. A partly selected item
 * still takes its original list position when copied as a paragraph, so the following
 * items keep their numbers.
 */
function numberOrderedListItems(list: Element, start: number): void {
  Array.from(list.children).forEach((child, index) => {
    if (child.tagName === "LI") {
      child.setAttribute("value", String(start + index));
    }
  });
}

/**
 * The library renders an admonition as a box with a generated title. Keep it a quote
 * with its type, so it copies as its callout source rather than as the title's prose.
 * Only a whole-element copy does this: a selection cannot tell from its cloned markup
 * whether it holds the whole callout, so it copies the text it shows.
 */
function restoreAdmonitions(container: Element): void {
  const admonitions = Array.from(
    container.querySelectorAll(`[${MARKDOWN_ADMONITION_TYPE_ATTRIBUTE}]`),
  );
  for (const admonition of admonitions.toReversed()) {
    admonition.querySelector(`:scope > [${MARKDOWN_ADMONITION_TITLE_ATTRIBUTE}]`)?.remove();
    const quote = document.createElement("blockquote");
    quote.setAttribute(
      MARKDOWN_ADMONITION_TYPE_ATTRIBUTE,
      admonition.getAttribute(MARKDOWN_ADMONITION_TYPE_ATTRIBUTE) ?? "note",
    );
    quote.append(...admonition.childNodes);
    admonition.replaceWith(quote);
  }
}

function unwrapIncompleteTables(container: HTMLElement): void {
  for (const table of container.querySelectorAll("table")) {
    if (hasUsableTableColumnContract(table)) {
      continue;
    }
    const cells = Array.from(table.querySelectorAll("th, td"));
    const selectedContent = document.createDocumentFragment();
    cells.forEach((cell, index) => {
      if (index > 0) {
        selectedContent.append("\n");
      }
      selectedContent.append(...cell.childNodes);
    });
    table.replaceWith(selectedContent);
  }
}

function hasUsableTableColumnContract(table: Element): boolean {
  const headerWidth = table.querySelectorAll("thead th").length;
  return (
    headerWidth > 0 &&
    Array.from(table.querySelectorAll("tbody tr")).every(
      (row) => row.children.length <= headerWidth,
    )
  );
}
