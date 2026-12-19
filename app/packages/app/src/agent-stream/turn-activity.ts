import type { StreamItem } from "@/types/stream";

export type TurnActivity =
  | { kind: "thinking" }
  | { kind: "drafting" }
  | { kind: "tool"; name: string };

function itemForActivity(item: StreamItem): StreamItem | null {
  if (item.kind === "plugin" && item.source) return itemForActivity(item.source);
  return item;
}

function toolName(item: Extract<StreamItem, { kind: "tool_call" }>): string {
  return item.payload.source === "agent" ? item.payload.data.name : item.payload.data.toolName;
}

function toolIsRunning(item: Extract<StreamItem, { kind: "tool_call" }>): boolean {
  return item.payload.source === "agent"
    ? item.payload.data.status === "running"
    : item.payload.data.status === "executing";
}

/** The one-line current activity for a running turn, read from the latest visible work item. */
export function deriveTurnActivity(items: readonly StreamItem[]): TurnActivity | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const raw = items[index]!;
    if (raw.kind === "user_message") return null;
    const item = itemForActivity(raw);
    if (!item) continue;
    if (item.kind === "user_message") return null;
    if (item.kind === "tool_call") {
      if (toolIsRunning(item)) return { kind: "tool", name: toolName(item) };
      return { kind: "thinking" };
    }
    if (item.kind === "thought") return { kind: "thinking" };
    if (item.kind === "assistant_message") {
      return item.text.trim() ? { kind: "drafting" } : { kind: "thinking" };
    }
    if (item.kind === "todo_list" || item.kind === "plugin") return { kind: "thinking" };
  }
  return null;
}
