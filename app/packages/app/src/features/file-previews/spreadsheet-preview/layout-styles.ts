import type { WorkSheet } from "xlsx";
import { allNodes, checkedNumber, childNodes, firstNode, type RenderNode } from "./layout-xml";
import { SHEET_LAYOUT_LIMITS, type SavedBorder, type SavedCellStyle } from "./layout-types";

const DEFAULT_COLORS = [
  "FFFFFF",
  "000000",
  "E7E6E6",
  "44546A",
  "4472C4",
  "ED7D31",
  "A5A5A5",
  "FFC000",
  "5B9BD5",
  "70AD47",
  "0563C1",
  "954F72",
];
export function savedColor(value: unknown): string | undefined {
  return typeof value === "string" && /^(?:[a-f\d]{6}|[a-f\d]{8})$/i.test(value)
    ? `#${value.slice(-6)}`
    : undefined;
}
export function themeColors(tree?: RenderNode): string[] {
  const scheme = tree && allNodes(tree, "clrScheme")[0];
  return scheme
    ? scheme.children
        .filter((n) => n.name !== "#text")
        .map((n) => n.children.find((child) => child.name !== "#text"))
        .map((n, i) => n?.attributes.val ?? n?.attributes.lastClr ?? DEFAULT_COLORS[i])
    : DEFAULT_COLORS;
}
export function xmlColor(
  node: RenderNode | undefined,
  colors = DEFAULT_COLORS,
): string | undefined {
  if (!node) return undefined;
  const base = savedColor(
    node.attributes.rgb ?? node.attributes.lastClr ?? colors[Number(node.attributes.theme)],
  );
  if (!base || node.attributes.tint === undefined) return base;
  const tint = Math.max(-1, Math.min(1, checkedNumber(node.attributes.tint)));
  return (
    "#" +
    [1, 3, 5]
      .map((start) => {
        const channel = parseInt(base.slice(start, start + 2), 16);
        return Math.round(tint < 0 ? channel * (1 + tint) : channel * (1 - tint) + 255 * tint)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}
function border(node: RenderNode | undefined, colors: string[]): SavedBorder | undefined {
  const type = node?.attributes.style;
  if (!node || !type || type === "none") return undefined;
  let width = 1;
  if (type === "thick") width = 3;
  else if (type === "medium" || type.startsWith("medium")) width = 2;
  let style: SavedBorder["style"] = "solid";
  if (type.toLowerCase().includes("dash")) style = "dashed";
  else if (type === "dotted") style = "dotted";
  return { color: xmlColor(firstNode(node, "color"), colors) ?? "#000000", width, style };
}
const booleanNode = (node: RenderNode | undefined, key: string) => {
  const child = firstNode(node, key);
  return Boolean(child && child.attributes.val !== "0" && child.attributes.val !== "false");
};
function fontStyle(node: RenderNode | undefined, colors: string[]): SavedCellStyle {
  if (!node) return {};
  const family = firstNode(node, "name")?.attributes.val;
  return {
    fontFamily: family && /^[\p{L}\p{N} _.,-]{1,80}$/u.test(family) ? family : undefined,
    fontSize:
      (Math.max(6, Math.min(96, checkedNumber(firstNode(node, "sz")?.attributes.val, 11))) * 4) / 3,
    bold: booleanNode(node, "b"),
    italic: booleanNode(node, "i"),
    underline: booleanNode(node, "u"),
    color: xmlColor(firstNode(node, "color"), colors),
  };
}
function alignmentStyle(node: RenderNode | undefined): SavedCellStyle {
  if (!node) return {};
  const h = node.attributes.horizontal,
    v = node.attributes.vertical;
  let vertical: SavedCellStyle["vertical"] = "bottom";
  if (v === "top" || v === "center") vertical = v;
  return {
    horizontal: h === "left" || h === "center" || h === "right" ? h : undefined,
    vertical,
    wrap: node.attributes.wrapText === "1",
    rotation: checkedNumber(node.attributes.textRotation, 0, 255),
  };
}
export function xlsxCellStyles(tree: RenderNode | undefined, colors: string[]): SavedCellStyle[] {
  if (!tree) return [];
  const root = firstNode(tree, "styleSheet");
  if (!root) return [];
  const fonts = firstNode(root, "fonts")?.children.filter((n) => n.name !== "#text") ?? [];
  const fills = firstNode(root, "fills")?.children.filter((n) => n.name !== "#text") ?? [];
  const borders = firstNode(root, "borders")?.children.filter((n) => n.name !== "#text") ?? [];
  const formats = new Map(
    childNodes(firstNode(root, "numFmts") ?? tree, "numFmt").map((n) => [
      n.attributes.numFmtId,
      n.attributes.formatCode,
    ]),
  );
  const styles = childNodes(firstNode(root, "cellXfs") ?? tree, "xf");
  if (styles.length > SHEET_LAYOUT_LIMITS.styles) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  return styles.map((node) => {
    const fillNode = firstNode(fills[Number(node.attributes.fillId)], "patternFill");
    const borderNode = borders[Number(node.attributes.borderId)];
    return Object.assign(
      fontStyle(fonts[Number(node.attributes.fontId)], colors),
      alignmentStyle(firstNode(node, "alignment")),
      {
        fill:
          fillNode?.attributes.patternType === "solid"
            ? xmlColor(firstNode(fillNode, "fgColor"), colors)
            : undefined,
        numberFormat: formats.get(node.attributes.numFmtId),
        top: border(firstNode(borderNode, "top"), colors),
        bottom: border(firstNode(borderNode, "bottom"), colors),
        left: border(firstNode(borderNode, "left"), colors),
        right: border(firstNode(borderNode, "right"), colors),
      },
    );
  });
}
/** Preserve the style subset a binary/ODS decoder actually supplies, never claim absent fields. */
export function decodedCellStyle(sheet: WorkSheet, address: string): SavedCellStyle {
  const style: unknown = sheet[address]?.s;
  if (!style || typeof style !== "object") return {};
  const object = style as Record<string, unknown>;
  const font =
    object.font && typeof object.font === "object" ? (object.font as Record<string, unknown>) : {};
  const fill =
    object.fill && typeof object.fill === "object"
      ? (object.fill as Record<string, unknown>)
      : object;
  const foreground =
    fill.fgColor && typeof fill.fgColor === "object"
      ? (fill.fgColor as Record<string, unknown>)
      : {};
  const color =
    font.color && typeof font.color === "object" ? (font.color as Record<string, unknown>) : {};
  return {
    bold: typeof font.bold === "boolean" ? font.bold : undefined,
    italic: typeof font.italic === "boolean" ? font.italic : undefined,
    color: savedColor(color.rgb),
    fill: fill.patternType === "solid" ? savedColor(foreground.rgb) : undefined,
    fontFamily:
      typeof font.name === "string" && /^[\p{L}\p{N} _.,-]{1,80}$/u.test(font.name)
        ? font.name
        : undefined,
    fontSize:
      typeof font.sz === "number" && Number.isFinite(font.sz)
        ? (Math.min(96, Math.max(6, font.sz)) * 4) / 3
        : undefined,
  };
}
