import { prepareLayoutPackage, prepareLayoutFiles } from "./package";
import { sanitizeLayout } from "./markup";
import { OfficeReadError } from "../model";
import { Buffer } from "buffer";
import {
  disposeRenderedResources,
  requireRenderActive,
  type RenderActivity,
} from "./viewport-state";

export interface RenderedOfficeLayout {
  body: string;
  width: number;
  pages: number;
  partial: number;
}
export async function renderOfficeLayout(
  bytes: Uint8Array,
  format: string,
  slide: number,
  activity: RenderActivity = {},
): Promise<RenderedOfficeLayout> {
  requireRenderActive(activity);
  if (format === "DOC" || format === "PPT") {
    const { renderLegacyOfficeLayout } = await import("./legacy-render");
    requireRenderActive(activity);
    const layout = await renderLegacyOfficeLayout(bytes, format, slide, activity);
    requireRenderActive(activity);
    const root = document.createElement("div");
    root.innerHTML = layout.body;
    return { ...layout, body: sanitizeLayout(root) };
  }
  if (format === "RTF") {
    const { renderRtfLayout } = await import("./rtf-layout");
    requireRenderActive(activity);
    const layout = renderRtfLayout(bytes),
      root = document.createElement("div");
    root.innerHTML = layout.body;
    requireRenderActive(activity);
    return { ...layout, body: sanitizeLayout(root) };
  }
  if (format === "ODT" || format === "ODP") {
    const { renderOdfLayout } = await import("./odf");
    requireRenderActive(activity);
    const files = await prepareLayoutFiles(bytes);
    requireRenderActive(activity);
    const layout = await renderOdfLayout(files, format, slide);
    requireRenderActive(activity);
    const root = document.createElement("div");
    const template = document.createElement("template");
    template.innerHTML = layout.body;
    root.append(template.content);
    return { ...layout, body: sanitizeLayout(root) };
  }
  const prepared = await prepareLayoutPackage(bytes);
  requireRenderActive(activity);
  const container = document.createElement("div");
  const dispose = () => disposeRenderedResources(container);
  activity.signal?.addEventListener("abort", dispose, { once: true });
  try {
    const { width, pages } =
      format === "DOCX"
        ? await renderDocx(prepared, container, activity)
        : await renderPptx(prepared, container, slide, activity);
    requireRenderActive(activity);
    return {
      body: sanitizeLayout(container),
      width: Math.min(4000, Math.max(200, width)),
      pages,
      partial: container.querySelectorAll("[data-pptx-fallback]").length,
    };
  } finally {
    activity.signal?.removeEventListener("abort", dispose);
    dispose();
  }
}

async function renderDocx(prepared: Uint8Array, container: HTMLElement, activity: RenderActivity) {
  let width = 816,
    pages = 1;
  const { renderAsync } = await import("docx-preview");
  requireRenderActive(activity);
  await renderAsync(prepared, container, container, {
    useBase64URL: true,
    renderAltChunks: false,
    renderChanges: false,
    renderComments: false,
    ignoreLastRenderedPageBreak: false,
    ignoreFonts: false,
  });
  requireRenderActive(activity);
  const page = container.querySelector<HTMLElement>("section.docx");
  if (!page) throw new OfficeReadError("OFFICE_UNSUPPORTED");
  const numericWidth = Number.parseFloat(page.style.width);
  if (Number.isFinite(numericWidth) && numericWidth > 0)
    width = numericWidth * (page.style.width.endsWith("pt") ? 4 / 3 : 1) + 32;
  pages = container.querySelectorAll("section.docx").length;

  return { width, pages };
}

async function renderPptx(
  prepared: Uint8Array,
  container: HTMLElement,
  slide: number,
  activity: RenderActivity,
) {
  let width = 1280,
    pages = 1;

  const {
    loadPresentation,
    getSlides,
    getSlideSize,
    findShapesWithMedia,
    getShapeMedia,
    getShapeBoundsResolved,
  } = await import("@office-kit/pptx");
  requireRenderActive(activity);
  const { renderSlideToSvg } = await import("@office-kit/pptx-preview");
  requireRenderActive(activity);
  const presentation = await loadPresentation(prepared);
  requireRenderActive(activity);
  const slides = getSlides(presentation);
  const current = slides[Math.min(slides.length - 1, Math.max(0, slide))];
  if (!current) throw new OfficeReadError("OFFICE_INVALID");
  const svg = renderSlideToSvg(presentation, current);
  const template = document.createElement("template");
  template.innerHTML = `<div class="slide">${svg}</div>`;
  container.append(template.content);
  const size = getSlideSize(presentation);
  const surface = container.firstElementChild as HTMLElement;
  surface.style.position = "relative";
  if (size && size.width > 0 && size.height > 0)
    for (const shape of findShapesWithMedia(current)) {
      requireRenderActive(activity);
      const media = getShapeMedia(shape),
        bounds = getShapeBoundsResolved(presentation, shape);
      if (
        !media ||
        media.kind === "online" ||
        !bounds ||
        !/^(?:video\/(?:mp4|webm|ogg)|audio\/(?:mpeg|mp4|ogg|wav))$/.test(media.contentType)
      )
        continue;
      const player = document.createElement(media.kind);
      player.controls = true;
      // The producer must not start metadata decoding in a detached, possibly stale job.
      player.preload = "none";
      player.src = `data:${media.contentType};base64,${Buffer.from(media.bytes).toString("base64")}`;
      player.style.cssText = `position:absolute;left:${(100 * bounds.x) / size.width}%;top:${(100 * bounds.y) / size.height}%;width:${(100 * bounds.w) / size.width}%;height:${(100 * bounds.h) / size.height}%`;
      surface.append(player);
    }
  const element = container.querySelector("svg");
  const box = element?.getAttribute("viewBox")?.split(/\s+/).map(Number);
  width = box?.[2] && Number.isFinite(box[2]) ? box[2] + 32 : 1280;
  pages = slides.length;

  return { width, pages };
}
