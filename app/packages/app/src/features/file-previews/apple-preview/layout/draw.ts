import { Buffer } from "buffer";
import {
  DrawableModel,
  ImageModel,
  TextStorage,
  type IWorkDocument,
  type ChartModel,
  type TableModel,
} from "cupertino-files";
import {
  rasterPixels,
  rasterMime,
  safeSvg,
  parseBoundedRenderXml,
} from "@/features/file-previews/office-preview/rendering/index";
import { ApplePreviewError } from "../errors";
import { escapeHtml, fill, color, number, px, appleImagePlacement } from "./styles";
import { renderStorage, AppleTextWork } from "./text";

export class AppleDrawing {
  readonly document: IWorkDocument;
  readonly images = new Map<bigint, string>();
  readonly tables: Map<bigint, TableModel>;
  readonly charts: Map<bigint, ChartModel>;
  readonly textWork: AppleTextWork;
  partial = 0;
  private pixels = 0;
  private imageCount = 0;
  private rendered = 0;
  private html = 0;
  constructor(document: IWorkDocument, signal?: AbortSignal) {
    this.document = document;
    this.textWork = new AppleTextWork(document.store, signal);
    this.tables = new Map(
      document
        .tables()
        .map((table) => [table.infoObject?.identifier ?? table.object.identifier, table]),
    );
    this.charts = new Map(document.charts().map((chart) => [chart.id, chart]));
  }
  fragment(value: string) {
    this.html += value.length;
    if (this.html > 24 * 1024 * 1024) throw new ApplePreviewError("APPLE_TOO_LARGE");
    return value;
  }
  async loadImages(signal?: AbortSignal) {
    const images = this.document.images();
    if (images.length > 100) throw new ApplePreviewError("APPLE_TOO_LARGE");
    for (const image of images) {
      signal?.throwIfAborted();
      const bytes = image.data();
      if (!bytes) continue;
      if (bytes.length > 8 * 1024 * 1024) throw new ApplePreviewError("APPLE_TOO_LARGE");
      let data = bytes,
        mime: string | undefined;
      const area = rasterPixels(bytes);
      if (area !== null) {
        this.reserve(bytes);
        mime = rasterMime(bytes) ?? undefined;
      } else if (/\.svg$/i.test(image.fileName ?? "")) {
        const tree = await parseBoundedRenderXml(bytes);
        signal?.throwIfAborted();
        data = new TextEncoder().encode(
          safeSvg(
            tree,
            (nested) => this.reserve(nested),
            (pixels) => this.reservePixels(pixels),
          ),
        );
        mime = "image/svg+xml";
      }
      if (mime)
        this.images.set(image.id, `data:${mime};base64,${Buffer.from(data).toString("base64")}`);
    }
  }
  private reserve(bytes: Uint8Array) {
    const pixels = rasterPixels(bytes);
    if (pixels === null) throw new ApplePreviewError("APPLE_TOO_LARGE");
    this.reservePixels(pixels);
  }
  private reservePixels(pixels: number) {
    if (
      !Number.isFinite(pixels) ||
      pixels <= 0 ||
      (this.pixels += pixels) > 32_000_000 ||
      ++this.imageCount > 100
    )
      throw new ApplePreviewError("APPLE_TOO_LARGE");
  }
  text(storage: TextStorage, start = 0, end?: number): string {
    return renderStorage(storage, (id) => this.attachment(id), start, end, this.textWork);
  }
  render(drawable: DrawableModel, inline = false): string {
    if (++this.rendered > 10000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const geometry = drawable.geometry();
    if (!geometry?.width || !geometry.height) {
      this.partial++;
      return "";
    }
    const placement =
      drawable.type === 3005
        ? appleImagePlacement(geometry, new ImageModel(this.document.store, drawable.object).crop())
        : undefined;
    if (placement?.partial) this.partial++;
    const frame = placement?.frame ?? geometry;
    const width = number(frame.width),
      height = number(frame.height);
    if (width <= 0 || height <= 0) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    const angle = number(geometry.angle, 0, 100000);
    const css = [
      inline
        ? "position:relative;display:inline-block;vertical-align:middle"
        : `position:absolute;left:${px(frame.x)};top:${px(frame.y)}`,
      `width:${px(width)};height:${px(height)};box-sizing:border-box;overflow:hidden`,
      `transform:rotate(${angle}rad)`,
    ];
    css.push(...this.appearance(drawable));
    const content = this.content(drawable, width, height, placement?.imageCss);
    return this.fragment(
      `<div data-apple-drawable="${drawable.id}" style="${escapeHtml(css.join(";"))}">${content}</div>`,
    );
  }
  private appearance(drawable: DrawableModel): string[] {
    const style = drawable.style()?.read();
    const css: string[] = [];
    if (style?.fill) {
      const background = fill(style.fill);
      if (background) css.push(`background:${background}`);
      else this.partial++;
    }
    if (style?.stroke)
      css.push(`border:${px(style.stroke.width, 1)} solid ${color(style.stroke.color) ?? "black"}`);
    if (style?.opacity !== undefined) css.push(`opacity:${number(style.opacity, 1, 1)}`);
    return css;
  }
  private content(
    drawable: DrawableModel,
    width: number,
    height: number,
    imageCss?: string,
  ): string {
    if (drawable.type === 3005) {
      const source = this.images.get(drawable.id);
      if (!source) {
        this.partial++;
        return "";
      }
      return `<img alt="${escapeHtml(drawable.accessibilityDescription ?? "")}" src="${source}" style="${escapeHtml(imageCss ?? "width:100%;height:100%;object-fit:fill")}">`;
    }
    const table = this.tables.get(drawable.id);
    if (table) return this.table(table);
    const chart = this.charts.get(drawable.id);
    if (chart) return this.chart(chart, width, height);
    const storage = this.document.store
      .currentReferencesOf(drawable.object)
      .map((id) => this.document.object(id))
      .find((object) => object?.type === 2001);
    if (storage) return this.text(new TextStorage(this.document.store, storage));
    // Unknown paths/groups/objects remain visible as their saved fill/outline, and are reported.
    this.partial++;
    return "";
  }
  attachment(id: bigint): string {
    const object = this.document.object(id);
    return object ? this.render(new DrawableModel(this.document.store, object), true) : "";
  }
  private table(table: TableModel): string {
    if (table.rowCount * table.columnCount > 20000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const rows: string[] = [];
    for (let row = 0; row < table.rowCount; row++) {
      const cells: string[] = [];
      for (let column = 0; column < table.columnCount; column++) {
        if (table.isCovered(row, column)) continue;
        const merge = table.mergeAt(row, column),
          style = table.cellFormatting(row, column);
        const css = [
          "border:1px solid #999;white-space:pre-wrap",
          `width:${px(table.columnWidth(column))}`,
        ];
        if (style?.fill) css.push(`background:${fill(style.fill) ?? "transparent"}`);
        const text = table.cellText(row, column);
        if (text.length > 1000000) throw new ApplePreviewError("APPLE_TOO_LARGE");
        cells.push(
          this.fragment(
            `<td rowspan="${merge?.rowCount ?? 1}" colspan="${merge?.columnCount ?? 1}" style="${escapeHtml(css.join(";"))}">${escapeHtml(text)}</td>`,
          ),
        );
      }
      rows.push(`<tr style="height:${px(table.rowHeight(row))}">${cells.join("")}</tr>`);
    }
    return `<table style="border-collapse:collapse;width:100%">${rows.join("")}</table>`;
  }
  private chart(chart: ChartModel, width: number, height: number): string {
    if (chart.rowCount * chart.columnCount > 20000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const series = chart.series(),
      type = chart.chartType.toLowerCase();
    if (!/bar|column|line|area/.test(type)) {
      this.partial++;
      return "";
    }
    if (/3d|stack/.test(type)) this.partial++;
    const values = series.flatMap((item) =>
      item.values.map((value) => (value.type === "number" ? number(value.value, 0, 1e15) : 0)),
    );
    const max = Math.max(1, ...values.map((value) => Math.abs(value))),
      count = Math.max(1, ...series.map((item) => item.values.length));
    const palette = ["#2e75b6", "#ed7d31", "#70ad47", "#a64d79"],
      fragments: string[] = [];
    series.forEach((item, seriesIndex) => {
      const points: string[] = [];
      item.values.forEach((value, index) => {
        const amount = value.type === "number" ? number(value.value, 0, 1e15) : 0;
        const x = 30 + (index * (width - 40)) / count,
          y = height - 30 - (amount / max) * (height - 50);
        points.push(`${x},${y}`);
        if (!/line|area/.test(type))
          fragments.push(
            `<rect x="${x + (seriesIndex * (width - 40)) / count / Math.max(1, series.length)}" y="${Math.min(y, height - 30)}" width="${((width - 40) / count / Math.max(1, series.length)) * 0.8}" height="${Math.abs(height - 30 - y)}" fill="${palette[seriesIndex % palette.length]}"/>`,
          );
      });
      if (/line|area/.test(type))
        fragments.push(
          `<polyline points="${points.join(" ")}" fill="none" stroke="${palette[seriesIndex % palette.length]}" stroke-width="2"/>`,
        );
    });
    // Cached chart data is rendered; unsupported authoring effects are reported separately.
    this.partial++;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%"><path d="M30 10V${height - 30}H${width - 10}" fill="none" stroke="#777"/>${fragments.join("")}</svg>`;
  }
}
