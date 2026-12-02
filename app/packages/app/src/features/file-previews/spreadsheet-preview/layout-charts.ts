import { allNodes, firstNode, valueText, checkedNumber, type RenderNode } from "./layout-xml";
import { SHEET_LAYOUT_LIMITS, type SavedChart, type SavedChartSeries } from "./layout-types";
import { savedColor } from "./layout-styles";
const SERIES_COLORS = ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"];
function cachedPoints(node: RenderNode | undefined): string[] {
  if (!node) return [];
  const cache =
    allNodes(node, "numCache")[0] ??
    allNodes(node, "strCache")[0] ??
    allNodes(node, "numLit")[0] ??
    allNodes(node, "strLit")[0];
  if (!cache) return [];
  const points = allNodes(cache, "pt");
  if (points.length > SHEET_LAYOUT_LIMITS.chartPoints) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  const count = checkedNumber(
    firstNode(cache, "ptCount")?.attributes.val,
    points.length,
    SHEET_LAYOUT_LIMITS.chartPoints,
  );
  const values = Array.from({ length: Math.max(0, Math.floor(count)) }, () => "");
  for (const point of points) {
    const index = checkedNumber(point.attributes.idx, 0, SHEET_LAYOUT_LIMITS.chartPoints);
    if (Number.isInteger(index) && index >= 0 && index < values.length)
      values[index] = valueText(firstNode(point, "v"));
  }
  return values;
}
function cachedSeries(node: RenderNode, index: number): SavedChartSeries | null {
  const values = cachedPoints(firstNode(node, "val"));
  if (!values.length) return null;
  const numbers = values.map((value) => (value === "" ? Number.NaN : Number(value)));
  if (numbers.some((value) => !Number.isFinite(value))) return null;
  const tx = firstNode(node, "tx");
  const name = valueText(firstNode(tx, "v")) || cachedPoints(tx)[0] || `Series ${index + 1}`;
  const color =
    savedColor(allNodes(node, "srgbClr")[0]?.attributes.val) ??
    SERIES_COLORS[index % SERIES_COLORS.length];
  return { name, values: numbers, labels: cachedPoints(firstNode(node, "cat")), color };
}
/** Simple authored chart kinds, using saved caches only. No formula or external-data evaluation. */
function supportedChartType(node: RenderNode): SavedChart["type"] | null {
  if (node.name.endsWith("barChart"))
    return firstNode(node, "barDir")?.attributes.val === "bar" ? null : "bar";
  if (node.name.endsWith("lineChart")) return "line";
  if (node.name.endsWith("pieChart")) return "pie";
  return null;
}
export function readCachedChart(tree: RenderNode): SavedChart | null {
  const plots = allNodes(tree, "plotArea")[0];
  if (!plots) return null;
  const charts = plots.children.filter((n) => n.name.endsWith("Chart"));
  if (charts.length !== 1) return null;
  const node = charts[0];
  const type = supportedChartType(node);
  if (!type) return null;
  const grouping = firstNode(node, "grouping")?.attributes.val;
  if (grouping && !["standard", "clustered"].includes(grouping)) return null;
  const seriesNodes = node.children.filter((n) => n.name.endsWith(":ser") || n.name === "ser");
  if (!seriesNodes.length || seriesNodes.length > SHEET_LAYOUT_LIMITS.chartSeries) return null;
  const series = seriesNodes
    .map(cachedSeries)
    .filter((value): value is SavedChartSeries => value !== null);
  if (
    series.length !== seriesNodes.length ||
    (type === "pie" && (series.length !== 1 || series[0].values.some((value) => value < 0)))
  )
    return null;
  const titleNode = allNodes(tree, "title")[0];
  return { type, title: titleNode ? allNodes(titleNode, "t").map(valueText).join("") : "", series };
}
