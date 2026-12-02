import { expect, it } from "vitest";
import type { StreamItem, ToolCallItem } from "@/types/stream";
import { createStreamPresentation } from "./presentation";

const displayForLevel = { detailed: "full", overview: "collapseToolCalls" } as const;

it.each(["detailed", "overview"] as const)(
  "keeps a split sentence readable in %s while retaining its tool card",
  (level) => {
    const timestamp = new Date("2026-09-22T00:00:00.000Z");
    const left: StreamItem = {
      kind: "assistant_message",
      id: "left",
      turnId: "turn-1",
      text: "Users should not need separate",
      timestamp,
    };
    const call: ToolCallItem = {
      kind: "tool_call",
      id: "pairing",
      turnId: "turn-1",
      timestamp,
      payload: {
        source: "agent",
        data: {
          provider: "codex",
          callId: "pairing",
          name: "Shell",
          status: "completed",
          error: null,
          detail: { type: "unknown", input: null, output: null },
        },
      },
    };
    const right: StreamItem = {
      kind: "assistant_message",
      id: "right",
      turnId: "turn-1",
      text: "tools or manual setup.",
      timestamp,
    };
    const present = createStreamPresentation();
    const pluginInputOrder: string[] = [];
    const presented = present({
      tail: [left, call],
      head: [right],
      transform: ({ item }) => {
        pluginInputOrder.push(item.type);
        return undefined;
      },
      display: displayForLevel[level],
      expandedTurnHostIds: new Set<string>(),
      isTurnActive: true,
    });
    expect(pluginInputOrder).toEqual(["assistant_message", "tool_call", "assistant_message"]);
    expect(presented.tail.map((item) => item.id)).toEqual([call.id]);
    expect(presented.head).toEqual([
      {
        ...left,
        text: "Users should not need separate tools or manual setup.",
        timelineCursor: undefined,
      },
    ]);
    // A lone card is not a group (only runs of two or more fold), but it stays as its own row.
    if (level === "overview") expect(presented.groupsByHostId.has(call.id)).toBe(false);
  },
);
