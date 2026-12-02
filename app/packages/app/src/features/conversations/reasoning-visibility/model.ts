import type { StreamItem } from "@/types/stream";

/** This requests readable summaries, independently of the model's reasoning effort. */
export function reasoningSummaryPreference(showThinking: boolean): "auto" | "none" {
  return showThinking ? "auto" : "none";
}

/** Filter presentation only; canonical history and provider events retain their content. */
export function visibleReasoningItems(items: StreamItem[], showThinking: boolean): StreamItem[] {
  if (showThinking) return items;
  const visible = items.filter((item) => item.kind !== "thought");
  return visible.length === items.length ? items : visible;
}
