import { describe, expect, it } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { StreamItem, ToolCallItem } from "@/types/stream";
import { collapseTurns } from "@/agent-stream/turn-collapse/model";
import { isGroupableToolCall } from "@/tool-calls/detail-level/grouping";
import { drawsCardWhenAlone } from "./call-cards";

function toolCall(name: string, input: unknown, output: unknown): ToolCallItem {
  const detail = { type: "unknown", input, output } as ToolCallDetail;
  return {
    kind: "tool_call",
    id: name,
    timestamp: new Date(0),
    payload: {
      source: "agent",
      data: { provider: "mock", callId: name, name, status: "completed", error: null, detail },
    },
  };
}

function fold(calls: StreamItem[]) {
  const tail: StreamItem[] = [
    { kind: "user_message", id: "ask", text: "go", timestamp: new Date(0) },
    ...calls,
    { kind: "assistant_message", id: "reply", text: "done", timestamp: new Date(0) },
  ];
  const collapsed = collapseTurns({
    tail,
    isLatestTurnOpen: false,
    expandedHostIds: new Set(),
    unfoldedHostIds: new Set(),
    getGroupedCalls: () => undefined,
    previousSummaryRowsByHostId: new Map(),
  });
  return { tail, folded: collapsed.tail };
}

const expiresAt = 2_000_000_000_000;
const standing: [string, unknown, unknown][] = [
  [
    "mcp__amble__offer_check_in",
    {},
    { type: "offered", subject: "the release page", focus: "new builds" },
  ],
  [
    "mcp__amble__set_bot_computer_grant",
    { agentId: "bot", enabled: true },
    { status: "awaiting_owner_approval", approvalId: "approval-1", expiresAt },
  ],
  [
    "mcp__amble__prepare_bot_connection_action",
    {},
    {
      type: "action",
      action: {
        id: "action-1",
        digest: "a".repeat(64),
        status: "pending",
        requiresApproval: true,
        expiresAt,
        target: { agentId: "a", dotId: "d", workspaceId: "w" },
      },
    },
  ],
  [
    "mcp__amble__bot_browser_type",
    {},
    {
      code: "BOT_ACTION_CREDENTIAL_HANDOFF",
      detail: { status: "owner_must_do", planned: { host: "example.com" } },
    },
  ],
  [
    "mcp__amble__create_space_page",
    {},
    {
      type: "receipt",
      receipt: {
        requestId: "r",
        digest: "a".repeat(64),
        kind: "created",
        pageId: "page",
        spaceId: "space",
        revision: 1,
        deleted: false,
      },
    },
  ],
  ["mcp__amble__pause_schedule", { id: "schedule-1" }, {}],
];

describe("tool calls with a card under them", () => {
  it.each(standing)("keeps %s out of tool-call groups", (name, input, output) => {
    expect(isGroupableToolCall(toolCall(name, input, output))).toBe(false);
  });

  it.each(standing)("keeps %s in the chat when its turn folds", (name, input, output) => {
    const card = toolCall(name, input, output);
    const work = toolCall("read_file", {}, {});
    const { folded } = fold([work, card]);
    expect(folded).toContain(card);
    expect(folded).not.toContain(work);
  });

  it("adds no summary row to a turn that is only a card and a reply", () => {
    const [name, input, output] = standing[0]!;
    const { tail, folded } = fold([toolCall(name, input, output)]);
    expect(folded).toEqual(tail);
  });

  it("still groups computer actions, which draw their card when alone or opened", () => {
    const click = toolCall("mcp__amble__bot_browser_click", {}, {});
    expect(isGroupableToolCall(click)).toBe(true);
    expect(click.payload.source === "agent" && drawsCardWhenAlone(click.payload.data)).toBe(true);
  });

  it("leaves a call with no card alone", () => {
    const read = toolCall("read_file", {}, {});
    expect(isGroupableToolCall(read)).toBe(true);
    expect(read.payload.source === "agent" && drawsCardWhenAlone(read.payload.data)).toBe(false);
  });
});
