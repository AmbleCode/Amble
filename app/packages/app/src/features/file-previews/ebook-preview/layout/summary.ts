import type { Counter } from "./svg";

export type LossCategory =
  | "images"
  | "graphics"
  | "media"
  | "fonts"
  | "styles"
  | "embedded"
  | "pageSize"
  | "other";
export interface LossItem {
  category: LossCategory;
  count: number;
}

const ORDER: LossCategory[] = [
  "images",
  "graphics",
  "media",
  "fonts",
  "styles",
  "embedded",
  "pageSize",
  "other",
];

function categoryOf(key: string): LossCategory {
  if (key === "image" || key === "video-poster") return "images";
  if (key === "svg" || key.startsWith("svg-")) return "graphics";
  if (key === "audio" || key === "video" || key === "media-source") return "media";
  if (key === "font-face-unusable") return "fonts";
  if (key === "css-url" || key === "css-size" || key === "stylesheet") return "styles";
  if (key.startsWith("embedded:")) return "embedded";
  if (key === "fixed-layout-size") return "pageSize";
  return "other";
}

/** What the layout could not show, grouped for one honest sentence (stable order, no zero rows). */
export function summarizeLosses(unsupported: Counter): LossItem[] {
  const totals = new Map<LossCategory, number>();
  for (const [key, count] of Object.entries(unsupported))
    if (count > 0) totals.set(categoryOf(key), (totals.get(categoryOf(key)) ?? 0) + count);
  return ORDER.filter((category) => totals.has(category)).map((category) => ({
    category,
    count: totals.get(category) ?? 0,
  }));
}

/** Scripts, form controls and similar active content removed by design. */
export const removedTotal = (removed: Counter) =>
  Object.values(removed).reduce((sum, n) => sum + n, 0);
