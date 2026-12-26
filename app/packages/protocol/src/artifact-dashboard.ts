// A dashboard artifact: several of the charts, tables and figures a Bot can draw, kept as one
// versioned document. The kind follows OpenBot's dashboards (CopilotKit/OpenBot, MIT, Copyright (c)
// 2026 CopilotKit); the blocks are Amble's own generative result shapes, checked by their schemas.
//
// The content is a fenced code block, so a computer or app that predates the kind still reads the
// library and shows the text.
import { parseGenerativeResult, type GenerativeResult } from "./bot-generative-results.js";

export const DASHBOARD_MAX_BLOCKS = 12;
export const DASHBOARD_COMPONENTS = [
  "show_metrics",
  "show_bar_chart",
  "show_line_chart",
  "show_pie_chart",
  "show_progress",
  "show_table",
] as const;

const OPEN = "```amble-dashboard\n";
const CLOSE = "\n```";

export const isDashboardContent = (content: string): boolean =>
  content.startsWith(OPEN) && content.endsWith(CLOSE);

/** The blocks to draw, or why this is not a dashboard. */
export function parseDashboardJson(json: string): GenerativeResult[] | string {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return "A dashboard is JSON.";
  }
  const blocks = (value as { blocks?: unknown } | null)?.blocks;
  if (!Array.isArray(blocks) || !blocks.length || blocks.length > DASHBOARD_MAX_BLOCKS)
    return `A dashboard is {"blocks": [...]} with 1 to ${DASHBOARD_MAX_BLOCKS} blocks.`;
  const results: GenerativeResult[] = [];
  for (const [index, block] of blocks.entries()) {
    const { component, value: args } = (block ?? {}) as { component?: unknown; value?: unknown };
    const known = (DASHBOARD_COMPONENTS as readonly unknown[]).includes(component);
    const result = known ? parseGenerativeResult(component, args) : null;
    if (!result)
      return `Block ${index + 1} is not {"component", "value"} with a component of ${DASHBOARD_COMPONENTS.join(", ")} and that tool's arguments.`;
    results.push(result);
  }
  return results;
}

export const dashboardContent = (json: string): string => `${OPEN}${json.trim()}${CLOSE}`;

export function parseDashboard(content: string): GenerativeResult[] | null {
  if (!isDashboardContent(content)) return null;
  const parsed = parseDashboardJson(content.slice(OPEN.length, -CLOSE.length));
  return typeof parsed === "string" ? null : parsed;
}
