import { utils } from "xlsx";
import {
  allNodes,
  checkedNumber,
  childNodes,
  firstNode,
  packageTarget,
  packageXml,
  type LayoutPackage,
  type RenderNode,
} from "./layout-xml";
import { checkedSavedImage } from "./layout-media";
import { combineSavedStyles } from "./layout-geometry";
import {
  emptySavedSheet,
  SHEET_LAYOUT_LIMITS,
  type SavedBorder,
  type SavedCellStyle,
  type SavedSheetLayout,
  type SavedWorkbookLayout,
} from "./layout-types";

export function odsLength(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = /^([\d.]+)(cm|mm|in|pt|px)$/.exec(value);
  if (!match) return undefined;
  const scale = { cm: 96 / 2.54, mm: 96 / 25.4, in: 96, pt: 4 / 3, px: 1 }[match[2]];
  const size = Number(match[1]) * (scale ?? 1);
  return Number.isFinite(size) && size >= 0 && size <= 16000 ? size : undefined;
}
const cssColor = (value: string | undefined) =>
  value && /^#[a-f\d]{6}$/i.test(value) ? value : undefined;
function odsBorder(value: string | undefined): SavedBorder | undefined {
  if (!value || value === "none") return undefined;
  const [widthText, type, colorText] = value.split(/\s+/);
  const width = odsLength(widthText);
  return width === undefined
    ? undefined
    : {
        width: Math.min(6, width),
        style: type === "dashed" || type === "dotted" ? type : ("solid" as const),
        color: cssColor(colorText) ?? "#000000",
      };
}
function odsStyle(node: RenderNode): SavedCellStyle {
  const text = firstNode(node, "text-properties")?.attributes ?? {};
  const cell = firstNode(node, "table-cell-properties")?.attributes ?? {};
  const paragraph = firstNode(node, "paragraph-properties")?.attributes ?? {};
  const h = paragraph["fo:text-align"],
    v = cell["style:vertical-align"];
  const commonBorder = odsBorder(cell["fo:border"]);
  let vertical: SavedCellStyle["vertical"];
  if (v === "middle") vertical = "center";
  else if (v === "top" || v === "bottom") vertical = v;
  return {
    ...odsTextStyle(text),
    fill: cssColor(cell["fo:background-color"]),
    horizontal: h === "center" || h === "right" || h === "left" ? h : undefined,
    vertical,
    wrap: cell["fo:wrap-option"] === undefined ? undefined : cell["fo:wrap-option"] === "wrap",
    rotation: checkedNumber(cell["style:rotation-angle"], 0, 360),
    top: odsBorder(cell["fo:border-top"]) ?? commonBorder,
    bottom: odsBorder(cell["fo:border-bottom"]) ?? commonBorder,
    left: odsBorder(cell["fo:border-left"]) ?? commonBorder,
    right: odsBorder(cell["fo:border-right"]) ?? commonBorder,
  };
}
function odsTextStyle(text: Record<string, string>): SavedCellStyle {
  const family = text["fo:font-family"] ?? text["style:font-name"];
  return {
    fontFamily: family && /^[\p{L}\p{N} _.,-]{1,80}$/u.test(family) ? family : undefined,
    fontSize: odsLength(text["fo:font-size"]),
    bold: text["fo:font-weight"] === undefined ? undefined : text["fo:font-weight"] === "bold",
    italic: text["fo:font-style"] === undefined ? undefined : text["fo:font-style"] === "italic",
    underline:
      text["style:text-underline-style"] === undefined
        ? undefined
        : text["style:text-underline-style"] !== "none",
    color: cssColor(text["fo:color"]),
  };
}
function repeated(node: RenderNode, key: string, maximum: number): number {
  const count = checkedNumber(node.attributes[key], 1, 1048576);
  return Math.min(maximum, Math.max(1, Math.floor(count)));
}
interface OdsStyles {
  cells: Map<string, SavedCellStyle>;
  columns: Map<string, number>;
  rows: Map<string, number>;
}
function styleCatalog(trees: RenderNode[]): OdsStyles {
  const nodes = trees.flatMap((tree) => allNodes(tree, "style"));
  if (nodes.length > SHEET_LAYOUT_LIMITS.styles) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  const cells = new Map<string, SavedCellStyle>(),
    columns = new Map<string, number>(),
    rows = new Map<string, number>();
  const byName = new Map(nodes.map((node) => [node.attributes["style:name"], node]));
  for (const node of nodes) {
    const name = node.attributes["style:name"];
    if (!name) continue;
    cells.set(name, inheritedOdsStyle(node, byName));
    const width = odsLength(
      firstNode(node, "table-column-properties")?.attributes["style:column-width"],
    );
    const height = odsLength(
      firstNode(node, "table-row-properties")?.attributes["style:row-height"],
    );
    if (width !== undefined) columns.set(name, Math.min(600, width));
    if (height !== undefined) rows.set(name, Math.min(600, height));
  }
  return { cells, columns, rows };
}
function inheritedOdsStyle(node: RenderNode, byName: Map<string, RenderNode>): SavedCellStyle {
  const chain: SavedCellStyle[] = [],
    seen = new Set<string>();
  let current: RenderNode | undefined = node;
  while (current) {
    const name = current.attributes["style:name"];
    if (seen.has(name) || chain.length >= 32) throw new Error("SPREADSHEET_LAYOUT_INVALID");
    seen.add(name);
    chain.push(odsStyle(current));
    current = byName.get(current.attributes["style:parent-style-name"]);
  }
  let style: SavedCellStyle = {};
  for (let i = chain.length - 1; i >= 0; i--) style = combineSavedStyles(style, chain[i]);
  return style;
}
async function odsFrames(
  pkg: LayoutPackage,
  cell: RenderNode,
  row: number,
  column: number,
  sheet: SavedSheetLayout,
): Promise<void> {
  for (const frame of allNodes(cell, "frame")) {
    const width = odsLength(frame.attributes["svg:width"]),
      height = odsLength(frame.attributes["svg:height"]);
    if (!width || !height) {
      sheet.notices.add("SPREADSHEET_DRAWING_SIZE_UNSUPPORTED");
      continue;
    }
    const image = firstNode(frame, "image");
    const target = image && packageTarget("content.xml", image.attributes["xlink:href"] ?? "");
    if (!target) {
      sheet.notices.add("SPREADSHEET_ODS_OBJECT_UNSUPPORTED");
      continue;
    }
    const media = await checkedSavedImage(pkg, target);
    if (!media) {
      sheet.notices.add("SPREADSHEET_IMAGE_UNSUPPORTED");
      continue;
    }
    const anchorCell = frame.attributes["table:anchor-cell-address"];
    const anchor = anchorCell
      ? utils.decode_cell(anchorCell.split(".").at(-1)?.replaceAll("$", "") ?? "A1")
      : { r: row, c: column };
    if (anchor.r >= 10000 || anchor.c >= 200 || anchor.r < 0 || anchor.c < 0) {
      sheet.notices.add("SPREADSHEET_DRAWING_OUTSIDE_BOUNDS");
      continue;
    }
    if (frame.attributes["draw:transform"])
      sheet.notices.add("SPREADSHEET_IMAGE_TRANSFORM_UNSUPPORTED");
    sheet.drawings.push({
      id: `ods:${row}:${column}:${sheet.drawings.length}`,
      anchor: {
        from: anchor,
        offsetX: odsLength(frame.attributes["svg:x"]) ?? 0,
        offsetY: odsLength(frame.attributes["svg:y"]) ?? 0,
        width,
        height,
      },
      image: media,
    });
  }
}
async function odsTable(
  pkg: LayoutPackage,
  table: RenderNode,
  styles: OdsStyles,
): Promise<SavedSheetLayout> {
  const sheet = emptySavedSheet();
  let column = 0;
  for (const node of childNodes(table, "table-column")) {
    const count = repeated(node, "table:number-columns-repeated", Math.max(0, 200 - column));
    const width = styles.columns.get(node.attributes["table:style-name"]);
    for (let i = 0; i < count && column < 200; i++, column++)
      if (width !== undefined) sheet.columnWidths.set(column, width);
  }
  let row = 0,
    cells = 0;
  const rowNodes = allNodes(table, "table-row");
  for (const node of rowNodes) {
    const count = repeated(node, "table:number-rows-repeated", Math.max(0, 10000 - row));
    for (let repeat = 0; repeat < count && row < 10000; repeat++, row++) {
      const height = styles.rows.get(node.attributes["table:style-name"]);
      if (height !== undefined) sheet.rowHeights.set(row, height);
      if (node.attributes["table:visibility"] === "collapse") sheet.rowHeights.set(row, 0);
      column = 0;
      const added = await odsRowCells(pkg, node, styles, sheet, row, repeat);
      cells += added;
      if (cells > SHEET_LAYOUT_LIMITS.cells) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
    }
  }
  if (allNodes(table, "conditional-format").length)
    sheet.notices.add("SPREADSHEET_CONDITIONAL_STYLE_UNSUPPORTED");
  return sheet;
}
async function odsRowCells(
  pkg: LayoutPackage,
  node: RenderNode,
  styles: OdsStyles,
  sheet: SavedSheetLayout,
  row: number,
  repeat: number,
): Promise<number> {
  let column = 0;
  for (const cell of node.children.filter((n) =>
    /(?:^|:)(?:table-cell|covered-table-cell)$/.test(n.name),
  )) {
    const repeats = repeated(cell, "table:number-columns-repeated", Math.max(0, 200 - column));
    const style = styles.cells.get(cell.attributes["table:style-name"]);
    for (let i = 0; i < repeats && column < 200; i++, column++) {
      if (style) sheet.styles.set(utils.encode_cell({ r: row, c: column }), style);
      const rowSpan = repeated(cell, "table:number-rows-spanned", 10000 - row),
        colSpan = repeated(cell, "table:number-columns-spanned", 200 - column);
      if (rowSpan > 1 || colSpan > 1)
        sheet.merges.push({
          s: { r: row, c: column },
          e: { r: row + rowSpan - 1, c: column + colSpan - 1 },
        });
      if (repeat === 0 && i === 0) await odsFrames(pkg, cell, row, column, sheet);
    }
  }
  return column;
}
export async function readOdsLayout(
  pkg: LayoutPackage,
  layout: SavedWorkbookLayout,
): Promise<void> {
  const content = await packageXml(pkg, "content.xml");
  if (!content) throw new Error("SPREADSHEET_LAYOUT_INVALID");
  const stylesFile = await packageXml(pkg, "styles.xml");
  const styles = styleCatalog(stylesFile ? [stylesFile, content] : [content]);
  for (const table of allNodes(content, "table")) {
    const name = table.attributes["table:name"];
    if (layout.sheets.has(name)) layout.sheets.set(name, await odsTable(pkg, table, styles));
  }
}
