import { describe, expect, it } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { ToolCallItem } from "@/types/stream";
import { isGroupableToolCall } from "./grouping";

function toolCall(
  name: string,
  detail: ToolCallDetail = { type: "unknown", input: null, output: null },
) {
  return {
    kind: "tool_call",
    id: name,
    timestamp: new Date("2026-01-01T00:00:00.000Z"),
    payload: {
      source: "agent",
      data: { provider: "claude", callId: name, name, status: "completed", error: null, detail },
    },
  } as ToolCallItem;
}

describe("a Bot's drawing cards stay out of tool-call groups", () => {
  it.each([
    "show_bar_chart",
    "mcp__amble__show_table",
    "amble.show_form",
    "mcp__claude_ai_tools__show_metrics",
  ])("keeps %s visible on its own", (name) => {
    expect(isGroupableToolCall(toolCall(name))).toBe(false);
  });

  it.each(["request_browser_help", "mcp__amble__request_browser_help"])(
    "keeps the take-over card of %s on screen",
    (name) => {
      expect(isGroupableToolCall(toolCall(name))).toBe(false);
    },
  );

  it("still groups ordinary tool calls, including ones whose names only contain show", () => {
    expect(isGroupableToolCall(toolCall("read_file", { type: "read", filePath: "/a.ts" }))).toBe(
      true,
    );
    expect(isGroupableToolCall(toolCall("show_everything"))).toBe(true);
    expect(isGroupableToolCall(toolCall("mcp__show_bar_chart__ping"))).toBe(true);
  });
});
