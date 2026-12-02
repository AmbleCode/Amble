import { utils } from "xlsx";
import { preflightNumbersLayout, type SpreadsheetDocument } from "./model";
import { checkedSavedImage } from "./layout-media";
import { checkLayoutCurrent, type LayoutPackage } from "./layout-xml";
import {
  SHEET_LAYOUT_LIMITS,
  type SavedBorder,
  type SavedCellStyle,
  type SavedChart,
  type SavedSheetLayout,
  type SavedWorkbookLayout,
} from "./layout-types";
import type {
  Color,
  Stroke,
  CellFormatting,
  TableModel,
  NumbersDocument,
  CharacterFormatting,
  ChartModel,
  ImageModel,
  DrawableModel,
  GeometryInfo,
} from "cupertino-files";
import type { DrawingAnchor } from "./layout-types";
export interface NumbersTextStyleNode {
  id: bigint;
  character(): CharacterFormatting;
  parent(): NumbersTextStyleNode | undefined;
}

function numbersColor(color: Color | undefined): string | undefined {
  if (
    !color ||
    ![color.r, color.g, color.b].every(
      (value) => Number.isFinite(value) && value >= 0 && value <= 1,
    )
  )
    return undefined;
  return (
    "#" +
    [color.r, color.g, color.b]
      .map((value) =>
        Math.round(value * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function numbersBorder(stroke: Stroke | null | undefined): SavedBorder | undefined {
  if (!stroke || stroke.pattern === "none") return undefined;
  return {
    color: numbersColor(stroke.color) ?? "#000000",
    width: Math.min(
      6,
      Math.max(0, Number.isFinite(stroke.width) ? ((stroke.width ?? 1) * 4) / 3 : 1),
    ),
    style: Array.isArray(stroke.pattern) ? "dashed" : "solid",
  };
}
/** Follow only the public style parent chain, with cycle/depth denial before getters can recurse. */
export function boundedNumbersTextStyle(
  style: NumbersTextStyleNode | undefined,
): CharacterFormatting {
  const chain: CharacterFormatting[] = [];
  const seen = new Set<bigint>();
  while (style) {
    if (seen.has(style.id) || chain.length >= 32) throw new Error("SPREADSHEET_LAYOUT_INVALID");
    seen.add(style.id);
    chain.push(style.character());
    style = style.parent();
  }
  const result: CharacterFormatting = {};
  for (let i = chain.length - 1; i >= 0; i--) Object.assign(result, chain[i]);
  return result;
}
function numbersHorizontal(
  alignment: CellFormatting["horizontalAlignment"],
): SavedCellStyle["horizontal"] {
  if (alignment === "left" || alignment === 0) return "left";
  if (alignment === "right" || alignment === 1) return "right";
  if (alignment === "center" || alignment === 2) return "center";
  return undefined;
}
function numbersVertical(alignment: number | undefined): SavedCellStyle["vertical"] {
  if (alignment === 0) return "top";
  if (alignment === 1) return "center";
  if (alignment === 2) return "bottom";
  return undefined;
}
function numbersStyle(cell: CellFormatting, character: CharacterFormatting): SavedCellStyle {
  const family = character.fontName;
  const alignment = cell.horizontalAlignment;
  return {
    fontFamily: family && /^[\p{L}\p{N} _.,-]{1,80}$/u.test(family) ? family : undefined,
    fontSize:
      typeof character.fontSize === "number" && Number.isFinite(character.fontSize)
        ? (Math.min(96, Math.max(6, character.fontSize)) * 4) / 3
        : undefined,
    bold: character.bold,
    italic: character.italic,
    underline: character.underline === undefined ? undefined : character.underline > 0,
    color: numbersColor(character.fontColor),
    fill: cell.fill?.kind === "color" ? numbersColor(cell.fill.color) : undefined,
    horizontal: numbersHorizontal(alignment),
    vertical: numbersVertical(cell.verticalAlignment),
    wrap: cell.textWrap,
    top: numbersBorder(cell.borders?.top),
    right: numbersBorder(cell.borders?.right),
    bottom: numbersBorder(cell.borders?.bottom),
    left: numbersBorder(cell.borders?.left),
  };
}
function numbersBand(
  table: TableModel,
  band: "body" | "headerRow" | "headerColumn",
): SavedCellStyle {
  return numbersStyle(
    table.bandStyle(band)?.cell() ?? {},
    boundedNumbersTextStyle(table.bandTextStyle(band)),
  );
}
function boundedDimension(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 12000)
    throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  return Math.min(600, (value * 4) / 3);
}
async function numbersTable(
  pkg: LayoutPackage,
  table: TableModel,
  sheet: SavedSheetLayout,
  Style: typeof import("cupertino-files").StyleHandle,
): Promise<void> {
  if (
    table.rowCount > 10000 ||
    table.columnCount > 200 ||
    table.rowCount * table.columnCount > SHEET_LAYOUT_LIMITS.cells
  )
    throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  sheet.defaultStyle = numbersBand(table, "body");
  sheet.headerRowStyle = numbersBand(table, "headerRow");
  sheet.headerColumnStyle = numbersBand(table, "headerColumn");
  sheet.headerRows = table.headerRowCount;
  sheet.headerColumns = table.headerColumnCount;
  for (let row = 0; row < table.rowCount; row++)
    sheet.rowHeights.set(row, table.isRowHidden(row) ? 0 : boundedDimension(table.rowHeight(row)));
  for (let column = 0; column < table.columnCount; column++)
    sheet.columnWidths.set(
      column,
      table.isColumnHidden(column) ? 0 : boundedDimension(table.columnWidth(column)),
    );
  sheet.merges = table.merges().map((merge) => ({
    s: { r: merge.row, c: merge.column },
    e: { r: merge.row + merge.rowCount - 1, c: merge.column + merge.columnCount - 1 },
  }));
  if (
    sheet.merges.some(
      (merge) => merge.s.r < 0 || merge.s.c < 0 || merge.e.r >= 10000 || merge.e.c >= 200,
    )
  )
    throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  const cells = table.cells();
  if (cells.length > SHEET_LAYOUT_LIMITS.cells) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  for (const [i, cell] of cells.entries()) {
    if (i % 128 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      checkLayoutCurrent(pkg);
    }
    const text = table.textStyle(cell.row, cell.column);
    const character = text ? boundedNumbersTextStyle(new Style(table.store, text.object)) : {};
    const formatting = table.cellFormatting(cell.row, cell.column);
    if (formatting.fill && formatting.fill.kind !== "color")
      sheet.notices.add("SPREADSHEET_NUMBERS_STYLE_UNSUPPORTED");
    sheet.styles.set(
      utils.encode_cell({ r: cell.row, c: cell.column }),
      numbersStyle(formatting, character),
    );
  }
}
function numbersChart(chart: ChartModel): SavedChart | undefined {
  if (
    chart.rowCount > SHEET_LAYOUT_LIMITS.chartSeries ||
    chart.columnCount > SHEET_LAYOUT_LIMITS.chartPoints ||
    chart.seriesDirection !== 1
  )
    return undefined;
  const kinds: Record<string, SavedChart["type"]> = {
    column2D: "bar",
    line2D: "line",
    pie2D: "pie",
  };
  const type = kinds[chart.chartType];
  if (!type) return undefined;
  const labels = chart.columnNames();
  const series = chart.series().map((entry, i) => ({
    name: entry.name ?? `Series ${i + 1}`,
    values: entry.values.map((value) => (value.type === "number" ? value.value : Number.NaN)),
    labels,
    color: numbersChartColor(chart, i),
  }));
  if (
    !series.length ||
    series.some(
      (entry) => !entry.values.length || entry.values.some((value) => !Number.isFinite(value)),
    ) ||
    (type === "pie" && (series.length !== 1 || series[0].values.some((value) => value < 0)))
  )
    return undefined;
  return { type, title: "", series };
}
function numbersChartColor(chart: ChartModel, index: number): string {
  const fill = chart.seriesStyle(index)?.fill();
  return (
    (fill?.kind === "color" ? numbersColor(fill.color) : undefined) ??
    ["#4472C4", "#ED7D31", "#70AD47"][index % 3]
  );
}
function validateNumbersSnapshot(document: NumbersDocument): void {
  let count = 0,
    bytes = 0;
  const ids = new Set<bigint>();
  for (const component of document.store.components)
    for (const object of component.objects) {
      if (ids.has(object.identifier)) throw new Error("SPREADSHEET_LAYOUT_INVALID");
      ids.add(object.identifier);
      if (++count > 100000) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
      for (const payload of object.payloads)
        if ((bytes += payload.length) > SHEET_LAYOUT_LIMITS.expandedBytes)
          throw new Error("SPREADSHEET_LAYOUT_LIMIT");
    }
  if (document.sheets().length > 100) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
}
export async function readNumbersLayout(
  bytes: Uint8Array,
  workbook: SpreadsheetDocument,
  pkg: LayoutPackage,
  layout: SavedWorkbookLayout,
): Promise<void> {
  // Existing ZIP/Snappy/protobuf/table/cell preflight is mandatory BEFORE this parser is imported/called.
  preflightNumbersLayout(bytes);
  checkLayoutCurrent(pkg);
  const { NumbersDocument, DrawableModel, StyleHandle } = await import("cupertino-files");
  checkLayoutCurrent(pkg);
  const document = NumbersDocument.load(bytes);
  validateNumbersSnapshot(document);
  const images = new Map(document.images().map((image) => [image.id, image]));
  const charts = new Map(document.charts().map((chart) => [chart.id, chart]));
  let tables = 0;
  for (const sourceSheet of document.sheets()) {
    const sourceTables = document.tablesOnSheet(sourceSheet.id);
    const drawables = document.sheetContainer(sourceSheet.id).drawables();
    if ((tables += sourceTables.length) > 100 || drawables.length > 1000)
      throw new Error("SPREADSHEET_LAYOUT_LIMIT");
    for (const [index, table] of sourceTables.entries()) {
      // SheetJS represents each Numbers table as a tab, using this documented decoder naming rule.
      const name = index === 0 ? sourceSheet.name : `${sourceSheet.name}_${index}`;
      const sheet = name ? layout.sheets.get(name) : undefined;
      if (!sheet || !workbook.names.includes(name ?? "")) {
        layout.notices.add("SPREADSHEET_NUMBERS_TABLE_MAPPING_UNSUPPORTED");
        continue;
      }
      await numbersTable(pkg, table, sheet, StyleHandle);
      const origin = table.infoObject
        ? new DrawableModel(document.store, table.infoObject).geometry()
        : undefined;
      await readNumbersDrawables(pkg, sheet, drawables, images, charts, origin);
      sheet.notices.add("SPREADSHEET_NUMBERS_TABLE_CANVAS");
    }
  }
}

function numbersAnchor(geometry: GeometryInfo, origin: GeometryInfo | undefined): DrawingAnchor {
  const { x = 0, y = 0, width = 0, height = 0, angle = 0 } = geometry;
  const { x: originX = 0, y: originY = 0 } = origin ?? {};
  if (
    ![x, y, width, height, angle, originX, originY].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    width > 12000 ||
    height > 12000 ||
    Math.abs(x) > 1000000 ||
    Math.abs(y) > 1000000
  )
    throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  return {
    from: { r: 0, c: 0 },
    offsetX: ((x - originX) * 4) / 3,
    offsetY: ((y - originY) * 4) / 3,
    width: (width * 4) / 3,
    height: (height * 4) / 3,
  };
}
async function addNumbersImage(
  pkg: LayoutPackage,
  sheet: SavedSheetLayout,
  image: ImageModel,
  anchor: DrawingAnchor,
): Promise<void> {
  const data = image.data();
  if (!data) {
    sheet.notices.add("SPREADSHEET_MEDIA_MISSING");
    return;
  }
  const key = `numbers-image-${image.id}.${image.fileName?.split(".").at(-1) ?? "bin"}`;
  pkg.files.set(key, data);
  const saved = await checkedSavedImage(pkg, key);
  if (saved) sheet.drawings.push({ id: `numbers:${image.id}`, anchor, image: saved });
  else sheet.notices.add("SPREADSHEET_IMAGE_UNSUPPORTED");
}
function addNumbersChart(
  pkg: LayoutPackage,
  sheet: SavedSheetLayout,
  chart: ChartModel,
  anchor: DrawingAnchor,
): void {
  const saved = numbersChart(chart);
  if (!saved) {
    sheet.notices.add("SPREADSHEET_CHART_UNSUPPORTED");
    return;
  }
  if (++pkg.graphics > SHEET_LAYOUT_LIMITS.graphics) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  pkg.chartPoints += saved.series.reduce((sum, series) => sum + series.values.length, 0);
  if (pkg.chartPoints > SHEET_LAYOUT_LIMITS.chartPointsTotal)
    throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  sheet.drawings.push({ id: `numbers:${chart.id}`, anchor, chart: saved });
  sheet.notices.add("SPREADSHEET_CHART_STYLE_APPROXIMATION");
}
async function readNumbersDrawables(
  pkg: LayoutPackage,
  sheet: SavedSheetLayout,
  drawables: DrawableModel[],
  images: Map<bigint, ImageModel>,
  charts: Map<bigint, ChartModel>,
  origin: GeometryInfo | undefined,
): Promise<void> {
  for (const drawable of drawables) {
    checkLayoutCurrent(pkg);
    const image = images.get(drawable.id),
      chart = charts.get(drawable.id);
    if (!image && !chart) {
      if (drawable.type !== 6000) sheet.notices.add("SPREADSHEET_DRAWING_SHAPES_UNSUPPORTED");
      continue;
    }
    const geometry = drawable.geometry();
    if (!geometry) {
      sheet.notices.add("SPREADSHEET_DRAWING_SIZE_UNSUPPORTED");
      continue;
    }
    const anchor = numbersAnchor(geometry, origin);
    if (geometry.angle || image?.hasMask || image?.hasFilters)
      sheet.notices.add("SPREADSHEET_IMAGE_TRANSFORM_UNSUPPORTED");
    if (image) await addNumbersImage(pkg, sheet, image, anchor);
    else if (chart) addNumbersChart(pkg, sheet, chart, anchor);
  }
}
