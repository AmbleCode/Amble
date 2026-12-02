import { utils, type WorkSheet } from "xlsx";
import { readBoundedAppleArchive } from "@/features/file-previews/apple-preview/decoding/index";
import type { SpreadsheetDocument } from "./model";
import { SPREADSHEET_MAX_BYTES } from "./formats";
import {
  emptySavedSheet,
  SHEET_LAYOUT_LIMITS,
  type SavedWorkbookLayout,
  type SavedSheetLayout,
} from "./layout-types";
import {
  allNodes,
  checkedNumber,
  packageRelationships,
  packageXml,
  checkLayoutCurrent,
  type LayoutPackage,
  type RenderNode,
} from "./layout-xml";
import { xlsxCellStyles, themeColors } from "./layout-styles";
import { readSheetDrawings } from "./layout-media";
import { readOdsLayout } from "./layout-ods";
import { readNumbersLayout } from "./layout-numbers";
import { readXlsbDrawings } from "./layout-xlsb";
import { validateSavedMerges, drawingBox, sheetGeometry } from "./layout-geometry";

function xlsxSheetLayout(
  tree: RenderNode,
  sheet: SavedSheetLayout,
  styles: ReturnType<typeof xlsxCellStyles>,
): void {
  const cells = allNodes(tree, "c");
  if (cells.length > SHEET_LAYOUT_LIMITS.cells) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  for (const cell of cells) {
    const address = cell.attributes.r;
    if (!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(address ?? "")) continue;
    const point = utils.decode_cell(address);
    if (point.r >= 10000 || point.c >= 200) continue;
    const style = styles[Number(cell.attributes.s ?? "0")];
    if (style) sheet.styles.set(address, style);
  }
  readSheetDimensions(tree, sheet);
  const mergeNodes = allNodes(tree, "mergeCell");
  if (mergeNodes.length) sheet.merges = [];
  for (const merge of mergeNodes) {
    const range = utils.decode_range(merge.attributes.ref ?? "A1");
    if (range.s.r >= 0 && range.s.c >= 0 && range.e.r < 10000 && range.e.c < 200)
      sheet.merges.push(range);
    else sheet.notices.add("SPREADSHEET_MERGE_OUTSIDE_BOUNDS");
  }
  if (allNodes(tree, "conditionalFormatting").length)
    sheet.notices.add("SPREADSHEET_CONDITIONAL_STYLE_UNSUPPORTED");
  if ([...sheet.styles.values()].some((style) => style.rotation))
    sheet.notices.add("SPREADSHEET_TEXT_ROTATION_UNSUPPORTED");
}
function readSheetDimensions(tree: RenderNode, sheet: SavedSheetLayout): void {
  for (const row of allNodes(tree, "row")) {
    const index = checkedNumber(row.attributes.r, 1, 1048576) - 1;
    if (index < 0 || index >= 10000) continue;
    if (row.attributes.hidden === "1") sheet.rowHeights.set(index, 0);
    else if (row.attributes.ht)
      sheet.rowHeights.set(
        index,
        Math.max(0, Math.min(600, (checkedNumber(row.attributes.ht) * 4) / 3)),
      );
  }
  for (const col of allNodes(tree, "col")) {
    const min = checkedNumber(col.attributes.min, 1, 16384) - 1,
      max = Math.min(199, checkedNumber(col.attributes.max, min + 1, 16384) - 1);
    const width =
      col.attributes.hidden === "1"
        ? 0
        : Math.min(600, Math.max(0, checkedNumber(col.attributes.width, 16) * 7 + 5));
    for (let i = Math.max(0, min); i <= max; i++) sheet.columnWidths.set(i, width);
  }
}
async function readXlsxLayout(pkg: LayoutPackage, layout: SavedWorkbookLayout): Promise<void> {
  const book = await packageXml(pkg, "xl/workbook.xml");
  if (!book) return;
  const rels = await packageRelationships(pkg, "xl/workbook.xml");
  const styleRelation = [...rels.values()].find((r) => r.type.endsWith("/styles"));
  const themeRelation = [...rels.values()].find((r) => r.type.endsWith("/theme"));
  const theme = await packageXml(pkg, themeRelation?.target ?? "xl/theme/theme1.xml");
  const styles = xlsxCellStyles(
    await packageXml(pkg, styleRelation?.target ?? "xl/styles.xml"),
    themeColors(theme),
  );
  for (const node of allNodes(book, "sheet")) {
    const sheet = layout.sheets.get(node.attributes.name);
    if (!sheet) continue;
    const relation = rels.get(node.attributes["r:id"]);
    if (!relation?.target) {
      sheet.notices.add("SPREADSHEET_EXTERNAL_MEDIA_BLOCKED");
      continue;
    }
    const tree = await packageXml(pkg, relation.target);
    if (!tree) continue;
    xlsxSheetLayout(tree, sheet, styles);
    await readSheetDrawings(pkg, relation.target, tree, sheet);
  }
}
export function decodedSheetLayout(sheet: WorkSheet): SavedSheetLayout {
  const layout = emptySavedSheet();
  layout.merges = (sheet["!merges"] ?? []).filter(
    (merge) => merge.s.r >= 0 && merge.s.c >= 0 && merge.e.r < 10000 && merge.e.c < 200,
  );
  sheet["!cols"]?.slice(0, 200).forEach((col, i) => {
    if (col?.hidden) layout.columnWidths.set(i, 0);
    else if (col?.wpx !== undefined)
      layout.columnWidths.set(i, Math.min(600, Math.max(0, col.wpx)));
  });
  sheet["!rows"]?.slice(0, 10000).forEach((row, i) => {
    if (row?.hidden) layout.rowHeights.set(i, 0);
    else if (row?.hpx !== undefined || row?.hpt !== undefined)
      layout.rowHeights.set(i, Math.min(600, Math.max(0, row.hpx ?? ((row.hpt ?? 24) * 4) / 3)));
  });
  return layout;
}
export async function readSpreadsheetLayout(
  bytes: Uint8Array,
  document: SpreadsheetDocument,
  filename: string,
  signal: AbortSignal = new AbortController().signal,
): Promise<SavedWorkbookLayout> {
  if (bytes.length > SPREADSHEET_MAX_BYTES) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  const layout: SavedWorkbookLayout = {
    sheets: new Map(
      document.names.map((name) => [name, decodedSheetLayout(document.workbook.Sheets[name])]),
    ),
    notices: new Set(),
    format: filename.split(".").at(-1)?.toLowerCase() ?? "",
  };
  if (signal.aborted) throw new Error("SPREADSHEET_LAYOUT_CANCELLED");
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    if (!["csv", "tsv"].includes(layout.format))
      layout.notices.add("SPREADSHEET_BINARY_MEDIA_UNSUPPORTED");
    return layout;
  }
  const files = readBoundedAppleArchive(bytes, { expanded: 0, members: 0 });
  const pkg: LayoutPackage = {
    files,
    signal,
    nodes: { nodes: 0, text: 0, attributes: 0 },
    graphics: 0,
    chartPoints: 0,
    pixels: 0,
    xmlBytes: 0,
  };
  checkLayoutCurrent(pkg);
  if (files.has("xl/workbook.xml")) await readXlsxLayout(pkg, layout);
  else if (files.has("xl/workbook.bin")) await readXlsbDrawings(pkg, layout);
  else if (files.has("content.xml")) await readOdsLayout(pkg, layout);
  else if (
    layout.format === "numbers" ||
    [...files.keys()].some((name) => /(?:^|\/)index\.zip$|index\/document\.iwa$/i.test(name))
  )
    await readNumbersLayout(bytes, document, pkg, layout);
  else layout.notices.add("SPREADSHEET_BINARY_MEDIA_UNSUPPORTED");
  checkLayoutCurrent(pkg);
  for (const [name, sheet] of layout.sheets) {
    validateSavedMerges(sheet);
    const geometry = sheetGeometry(document.workbook.Sheets[name], sheet);
    if (sheet.drawings.some((drawing) => !drawingBox(drawing, geometry)))
      sheet.notices.add("SPREADSHEET_DRAWING_OUTSIDE_BOUNDS");
  }
  return layout;
}
