import {
  DOCUMENT_RENDER_LIMITS,
  rasterPixels,
  safeSvg,
  parseBoundedRenderXml,
} from "@/features/file-previews/office-preview/rendering/index";
import {
  allNodes,
  checkedNumber,
  firstNode,
  packageRelationships,
  packageXml,
  valueText,
  checkLayoutCurrent,
  type LayoutPackage,
  type RenderNode,
  type PackageRelationship,
} from "./layout-xml";
import { readCachedChart } from "./layout-charts";
import { validateSavedSvgReferences } from "./layout-svg";
import {
  SHEET_LAYOUT_LIMITS,
  type DrawingAnchor,
  type SavedDrawing,
  type SavedSheetLayout,
} from "./layout-types";

const EMU = 9525;
export function mediaBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += 12288) {
    let chunk = "";
    for (let i = start; i < Math.min(start + 12288, bytes.length); i += 3) {
      const value = bytes[i] * 65536 + (bytes[i + 1] ?? 0) * 256 + (bytes[i + 2] ?? 0);
      chunk +=
        alphabet[value >>> 18] +
        alphabet[(value >>> 12) & 63] +
        (i + 1 < bytes.length ? alphabet[(value >>> 6) & 63] : "=") +
        (i + 2 < bytes.length ? alphabet[value & 63] : "=");
    }
    chunks.push(chunk);
  }
  return chunks.join("");
}
function reserveGraphic(pkg: LayoutPackage, pixels: number): void {
  if (++pkg.graphics > Math.min(DOCUMENT_RENDER_LIMITS.images, SHEET_LAYOUT_LIMITS.graphics))
    throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  pkg.pixels += pixels;
  if (pkg.pixels > DOCUMENT_RENDER_LIMITS.imagePixels) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
}
/** Raster/animation budget and inert-vector checks run before Image/SvgXml receives content. */
export async function checkedSavedImage(
  pkg: LayoutPackage,
  name: string,
): Promise<SavedDrawing["image"] | null> {
  checkLayoutCurrent(pkg);
  const bytes = pkg.files.get(name);
  if (!bytes) return null;
  if (bytes.length > 8 * 1024 * 1024) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  const pixels = rasterPixels(bytes);
  if (pixels !== null) {
    reserveGraphic(pkg, pixels);
    let mime = "image/jpeg";
    if (bytes[0] === 137) mime = "image/png";
    else if (bytes[0] === 71) mime = "image/gif";
    else if (bytes[0] === 82) mime = "image/webp";
    return { uri: `data:${mime};base64,${mediaBase64(bytes)}` };
  }
  return /\.svg$/i.test(name) ? checkedSvgImage(pkg, bytes) : null;
}
async function checkedSvgImage(
  pkg: LayoutPackage,
  bytes: Uint8Array,
): Promise<SavedDrawing["image"] | null> {
  const tree = await parseBoundedRenderXml(bytes, pkg.nodes);
  checkLayoutCurrent(pkg);
  validateSavedSvgReferences(tree);
  // Nested rasters and recursive references need a distinct budget/renderer; refuse here.
  if (
    ["image", "use", "pattern", "mask", "filter", "foreignObject"].some(
      (tag) => allNodes(tree, tag).length,
    )
  )
    return null;
  const root = firstNode(tree, "svg");
  if (!root) return null;
  return {
    uri: "",
    svg: safeSvg(
      tree,
      () => {
        throw new Error("SPREADSHEET_LAYOUT_INVALID");
      },
      (pixels) => reserveGraphic(pkg, pixels),
    ),
  };
}
function anchorCell(node: RenderNode | undefined) {
  if (!node) throw new Error("SPREADSHEET_LAYOUT_INVALID");
  const column = checkedNumber(valueText(firstNode(node, "col")), 0, 199);
  const row = checkedNumber(valueText(firstNode(node, "row")), 0, 9999);
  if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || row < 0)
    throw new Error("SPREADSHEET_LAYOUT_INVALID");
  return { r: row, c: column };
}
export function drawingAnchor(node: RenderNode): DrawingAnchor | null {
  const from = firstNode(node, "from");
  if (!from) return absoluteAnchor(node);
  const ext = firstNode(node, "ext");
  const to = firstNode(node, "to");
  const anchor: DrawingAnchor = {
    from: anchorCell(from),
    offsetX: checkedNumber(valueText(firstNode(from, "colOff")), 0, 1_000_000_000) / EMU,
    offsetY: checkedNumber(valueText(firstNode(from, "rowOff")), 0, 1_000_000_000) / EMU,
    width: ext ? checkedNumber(ext.attributes.cx, 0, 152400000) / EMU : 0,
    height: ext ? checkedNumber(ext.attributes.cy, 0, 152400000) / EMU : 0,
  };
  if (to) {
    anchor.to = anchorCell(to);
    anchor.toOffsetX = checkedNumber(valueText(firstNode(to, "colOff")), 0, 1_000_000_000) / EMU;
    anchor.toOffsetY = checkedNumber(valueText(firstNode(to, "rowOff")), 0, 1_000_000_000) / EMU;
  }
  return anchor;
}
function absoluteAnchor(node: RenderNode): DrawingAnchor | null {
  const position = firstNode(node, "pos"),
    size = firstNode(node, "ext");
  if (!position || !size) return null;
  return {
    from: { r: 0, c: 0 },
    offsetX: checkedNumber(position.attributes.x, 0, 1_000_000_000) / EMU,
    offsetY: checkedNumber(position.attributes.y, 0, 1_000_000_000) / EMU,
    width: checkedNumber(size.attributes.cx, 0, 152400000) / EMU,
    height: checkedNumber(size.attributes.cy, 0, 152400000) / EMU,
  };
}
function unsupportedDrawing(node: RenderNode, sheet: SavedSheetLayout): void {
  if (["sp", "grpSp", "cxnSp", "contentPart"].some((tag) => allNodes(node, tag).length))
    sheet.notices.add("SPREADSHEET_DRAWING_SHAPES_UNSUPPORTED");
  if (
    allNodes(node, "srcRect").length ||
    allNodes(node, "rot").length ||
    allNodes(node, "xfrm").some((n) => n.attributes.rot || n.attributes.flipH || n.attributes.flipV)
  )
    sheet.notices.add("SPREADSHEET_IMAGE_TRANSFORM_UNSUPPORTED");
}
export async function readSheetDrawings(
  pkg: LayoutPackage,
  sheetPart: string,
  tree: RenderNode,
  sheet: SavedSheetLayout,
): Promise<void> {
  const rels = await packageRelationships(pkg, sheetPart);
  for (const reference of allNodes(tree, "drawing")) {
    const rel = rels.get(reference.attributes["r:id"]);
    if (!rel?.target || rel.external) {
      sheet.notices.add("SPREADSHEET_EXTERNAL_MEDIA_BLOCKED");
      continue;
    }
    const drawing = await packageXml(pkg, rel.target);
    if (!drawing) {
      sheet.notices.add("SPREADSHEET_MEDIA_MISSING");
      continue;
    }
    const mediaRels = await packageRelationships(pkg, rel.target);
    const nodes = drawing.children
      .flatMap((root) => root.children)
      .filter((n) => n.name.endsWith("Anchor"));
    for (const [index, node] of nodes.entries()) {
      await addDrawing(pkg, node, mediaRels, sheet, `${rel.target}:${index}`);
    }
  }
  if (
    ["legacyDrawing", "oleObjects", "controls", "webPublishItems"].some(
      (tag) => allNodes(tree, tag).length,
    )
  )
    sheet.notices.add("SPREADSHEET_EMBEDDED_CONTENT_UNSUPPORTED");
}
async function addDrawing(
  pkg: LayoutPackage,
  node: RenderNode,
  relationships: Map<string, PackageRelationship>,
  sheet: SavedSheetLayout,
  id: string,
): Promise<void> {
  unsupportedDrawing(node, sheet);
  const anchor = drawingAnchor(node);
  if (!anchor) {
    sheet.notices.add("SPREADSHEET_ABSOLUTE_DRAWING_UNSUPPORTED");
    return;
  }
  const blip = allNodes(node, "blip")[0],
    chart = allNodes(node, "chart")[0];
  if (!blip && !chart) return;
  const reference = blip?.attributes["r:embed"] ?? chart?.attributes["r:id"] ?? "";
  const target = relationships.get(reference);
  if (!target?.target || target.external) {
    sheet.notices.add(
      target?.external ? "SPREADSHEET_EXTERNAL_MEDIA_BLOCKED" : "SPREADSHEET_MEDIA_MISSING",
    );
    return;
  }
  const item: SavedDrawing = { id, anchor };
  if (blip) item.image = (await checkedSavedImage(pkg, target.target)) ?? undefined;
  else if (chart) item.chart = await checkedChart(pkg, target.target);
  if (!item.image && !item.chart) {
    sheet.notices.add(chart ? "SPREADSHEET_CHART_UNSUPPORTED" : "SPREADSHEET_IMAGE_UNSUPPORTED");
    return;
  }
  if (item.chart) sheet.notices.add("SPREADSHEET_CHART_STYLE_APPROXIMATION");
  sheet.drawings.push(item);
}
async function checkedChart(pkg: LayoutPackage, target: string): Promise<SavedDrawing["chart"]> {
  const tree = await packageXml(pkg, target);
  const chart = tree ? (readCachedChart(tree) ?? undefined) : undefined;
  if (chart) {
    pkg.chartPoints += chart.series.reduce((sum, series) => sum + series.values.length, 0);
    if (pkg.chartPoints > SHEET_LAYOUT_LIMITS.chartPointsTotal)
      throw new Error("SPREADSHEET_LAYOUT_LIMIT");
    reserveGraphic(pkg, 0);
  }
  return chart;
}
