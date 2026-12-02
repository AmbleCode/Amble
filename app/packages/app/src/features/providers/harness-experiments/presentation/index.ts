import type { StreamItem } from "@/types/stream";

/** Presentation only; actionable warnings/errors and canonical history stay intact. */
export function visibleAccountHandoffMessages(items: StreamItem[], show: boolean): StreamItem[] {
  if (show) return items;
  const visible = items.filter(
    (item) =>
      item.kind !== "notification" ||
      item.sourceType !== "notification" ||
      item.level !== "info" ||
      !item.message.startsWith("AGENT_ACCOUNT_FORK:"),
  );
  return visible.length === items.length ? items : visible;
}
