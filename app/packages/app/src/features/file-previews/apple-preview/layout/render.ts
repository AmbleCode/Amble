import {
  KeynoteDocument,
  KeynoteSlide,
  PagesDocument,
  keynoteSchema,
  readFill,
  type PagesSection,
  type PageSetup,
} from "cupertino-files";
import { ApplePreviewError } from "../errors";
import { openAppleLayout } from "./read";
import { AppleDrawing } from "./draw";
import { escapeHtml, fill, number, px } from "./styles";

export interface AppleLayoutPage {
  body: string;
  width: number;
  height: number;
  title: string;
}
export interface AppleLayout {
  pages: AppleLayoutPage[];
  partial: number;
  flow: boolean;
}
const paperStyle =
  "position:relative;box-sizing:border-box;background:white;color:black;font-family:Helvetica,Arial,sans-serif;font-size:12pt;overflow:hidden";

export async function renderAppleLayout(
  bytes: Uint8Array,
  fileName: string,
  signal?: AbortSignal,
): Promise<AppleLayout> {
  try {
    signal?.throwIfAborted();
    const document = openAppleLayout(bytes, fileName),
      drawing = new AppleDrawing(document, signal);
    await drawing.loadImages(signal);
    signal?.throwIfAborted();
    const pages =
      document instanceof KeynoteDocument
        ? keynotePages(document, drawing, signal)
        : pagesPages(document, drawing, signal);
    if (!pages.length) throw new ApplePreviewError("APPLE_UNSUPPORTED");
    return {
      pages,
      partial: drawing.partial,
      flow: document instanceof PagesDocument && !document.isPageLayout,
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof ApplePreviewError) throw error;
    if (error && typeof error === "object" && "code" in error && error.code === "OFFICE_LIMIT")
      throw new ApplePreviewError("APPLE_TOO_LARGE");
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  }
}
function size(width: number | undefined, height: number | undefined, fallback: [number, number]) {
  const w = number(width, fallback[0]),
    h = number(height, fallback[1]);
  if (w <= 0 || h <= 0 || w * h > 16_000_000) throw new ApplePreviewError("APPLE_TOO_LARGE");
  return { width: (w * 4) / 3, height: (h * 4) / 3 };
}
function keynotePages(
  document: KeynoteDocument,
  drawing: AppleDrawing,
  signal?: AbortSignal,
): AppleLayoutPage[] {
  const slides = document.slides();
  if (slides.length > 200) throw new ApplePreviewError("APPLE_TOO_LARGE");
  const dimensions = document.slideSize(),
    geometry = size(dimensions?.width, dimensions?.height, [1024, 768]);
  return slides.map((slide) => {
    signal?.throwIfAborted();
    const masterObject = slide.masterId === undefined ? undefined : document.object(slide.masterId);
    const master = masterObject
      ? new KeynoteSlide(document, masterObject, masterObject, -1, 0)
      : undefined;
    const background = slideBackground(slide) ?? (master && slideBackground(master)) ?? "white";
    // Theme placeholders are replaced by slide-owned instances; other master furniture remains.
    const furniture = (master?.drawables() ?? []).filter((item) => ![7, 12].includes(item.type));
    const objects = [...furniture, ...slide.drawables()];
    if (objects.length > 10000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const body = objects.map((item) => drawing.render(item)).join("");
    if (slide.buildCount || slide.transition()?.enabled) drawing.partial++;
    return {
      width: geometry.width,
      height: geometry.height,
      title: slide.title ?? `Slide ${slide.index + 1}`,
      body: drawing.fragment(
        `<section class="slide apple-slide" style="${paperStyle};width:${geometry.width}px;height:${geometry.height}px;background:${escapeHtml(background)}">${body}</section>`,
      ),
    };
  });
}
function slideBackground(slide: KeynoteSlide) {
  const id = slide.object.message.getMessage(keynoteSchema.Slide.STYLE)?.getVarint(1);
  const style = id === undefined ? undefined : slide.document.object(id);
  return fill(readFill(style?.message.getMessage(11)?.getMessage(1)));
}
function pageFurniture(section: PagesSection | undefined, page: number, drawing: AppleDrawing) {
  let role = "odd";
  if (page === 0 && section?.firstPageDifferent) role = "first";
  else if (section?.evenOddDifferent && page % 2) role = "even";
  const templates = section?.templates() ?? [];
  const template = templates.find((item) => item.role === role) ?? templates[0];
  const master = section?.masterDrawables().find((item) => item.role === role)?.drawables ?? [];
  const header = (template?.headers ?? []).map((item) => drawing.text(item)).join("");
  const footer = (template?.footers ?? []).map((item) => drawing.text(item)).join("");
  return { header, footer, master };
}
function renderPaper(
  document: PagesDocument,
  drawing: AppleDrawing,
  section: PagesSection | undefined,
  page: number,
  start: number,
  end: number,
  setup: PageSetup,
  geometry: { width: number; height: number },
) {
  const storage = document.bodyOrUndefined,
    saved = pageFurniture(section, page, drawing);
  const furniture = [...saved.master, ...(document.floatingDrawables(page)?.drawables() ?? [])]
    .map((item) => drawing.render(item))
    .join("");
  const paragraphs = storage ? drawing.text(storage, start, end) : "";
  const padding = `${px(setup.topMargin, 72)} ${px(setup.rightMargin, 72)} ${px(setup.bottomMargin, 72)} ${px(setup.leftMargin, 72)}`;
  return `<section class="docx apple-page" data-apple-flow="${storage ? "continuous" : "positioned"}" style="${paperStyle};width:${geometry.width}px;min-height:${geometry.height}px;padding:${padding}"><header style="position:absolute;left:${px(setup.leftMargin, 72)};right:${px(setup.rightMargin, 72)};top:${px(setup.headerMargin, 36)}">${saved.header}</header>${furniture}<div>${paragraphs}</div><footer style="position:absolute;left:${px(setup.leftMargin, 72)};right:${px(setup.rightMargin, 72)};bottom:${px(setup.footerMargin, 36)}">${saved.footer}</footer></section>`;
}
function pagesPages(
  document: PagesDocument,
  drawing: AppleDrawing,
  signal?: AbortSignal,
): AppleLayoutPage[] {
  const setup = document.pageSetup(),
    geometry = size(setup.pageWidth, setup.pageHeight, [612, 792]);
  const storage = document.bodyOrUndefined,
    text = storage?.text ?? "",
    boundaries = [0];
  for (let position = 0; position < text.length; position++)
    if (text[position] === "\f") boundaries.push(position + 1);
  const floating = document.floatingDrawablePages();
  if (floating.length > 200) throw new ApplePreviewError("APPLE_TOO_LARGE");
  const count = Math.max(boundaries.length, ...floating.map((index) => index + 1), 1);
  if (count > 200) throw new ApplePreviewError("APPLE_TOO_LARGE");
  const sections = document.sections(),
    pages: AppleLayoutPage[] = [];
  if (sections.length > 200) throw new ApplePreviewError("APPLE_TOO_LARGE");
  for (let page = 0; page < count; page++) {
    signal?.throwIfAborted();
    const start = boundaries[page] ?? text.length,
      end = boundaries[page + 1] ?? text.length;
    const section =
      sections.find((item) => item.start <= start && item.end >= start) ?? sections[0];
    const body = renderPaper(document, drawing, section, page, start, end, setup, geometry);
    pages.push({ ...geometry, title: `Page ${page + 1}`, body: drawing.fragment(body) });
  }
  return pages;
}
