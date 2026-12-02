import { describe, expect, it } from "vitest";
import type { FetchAgentTimelinePayload } from "@getpaseo/client/internal/daemon-client";
import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";
import type { StreamItem } from "@/types/stream";
import { applyChatHistoryPage, chatHistoryPageRequest, type ChatHistoryTimeline } from "./timeline";

const BOUNDARY = { epoch: "epoch-1", seq: 4 };

function entry(seqStart: number, seqEnd: number, item: AgentTimelineItem) {
  return {
    seqStart,
    seqEnd,
    sourceSeqRanges: [{ startSeq: seqStart, endSeq: seqEnd }],
    collapsed: [],
    provider: "codex",
    timestamp: new Date(seqEnd * 1000).toISOString(),
    item,
  };
}

function page(
  entries: FetchAgentTimelinePayload["entries"],
  patch: Partial<FetchAgentTimelinePayload> = {},
): FetchAgentTimelinePayload {
  const first = entries[0]?.seqStart ?? null;
  const last = entries.at(-1)?.seqEnd ?? null;
  return {
    requestId: "request",
    agentId: "source-agent",
    agent: null,
    direction: "before",
    projection: "projected",
    epoch: "epoch-1",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 1, maxSeq: 9, nextSeq: 10 },
    startCursor: first === null ? null : { epoch: "epoch-1", seq: first },
    endCursor: last === null ? null : { epoch: "epoch-1", seq: last },
    hasOlder: false,
    hasNewer: true,
    error: null,
    entries,
    ...patch,
  };
}

function texts(items: StreamItem[]): string[] {
  return items.flatMap((item) =>
    item.kind === "user_message" || item.kind === "assistant_message" ? [item.text] : [],
  );
}

function applyFirst(payload: FetchAgentTimelinePayload): ChatHistoryTimeline {
  const result = applyChatHistoryPage({ boundary: BOUNDARY, current: null, payload });
  if (result.kind !== "timeline") throw new Error("Expected a bounded timeline");
  return result.timeline;
}

describe("chat history source timeline", () => {
  it("requests the page that ends at the fork boundary", () => {
    expect(chatHistoryPageRequest({ boundary: BOUNDARY, current: null, limit: 40 })).toEqual({
      direction: "before",
      cursor: { epoch: "epoch-1", seq: 5 },
      limit: 40,
      projection: "projected",
    });
  });

  it("shows only the conversation up to the fork point", () => {
    const timeline = applyFirst(
      page([
        entry(1, 1, { type: "user_message", text: "Plan the work", messageId: "user-1" }),
        entry(2, 4, { type: "assistant_message", text: "Here is the plan" }),
        entry(5, 5, { type: "user_message", text: "After the fork", messageId: "user-2" }),
      ]),
    );

    expect(texts([...timeline.head, ...timeline.tail])).toEqual([
      "Plan the work",
      "Here is the plan",
    ]);
  });

  it("refuses a page whose entry crosses the fork point", () => {
    const result = applyChatHistoryPage({
      boundary: BOUNDARY,
      current: null,
      payload: page([entry(2, 6, { type: "assistant_message", text: "Grew after the fork" })]),
    });

    expect(result).toEqual({ kind: "boundary_unavailable" });
  });

  it("refuses a rewritten source timeline", () => {
    const result = applyChatHistoryPage({
      boundary: BOUNDARY,
      current: null,
      payload: page([entry(1, 1, { type: "user_message", text: "Rewritten" })], {
        epoch: "epoch-2",
      }),
    });

    expect(result).toEqual({ kind: "boundary_unavailable" });
  });

  it("loads older pages before the first loaded entry", () => {
    const timeline = applyFirst(
      page([entry(3, 4, { type: "user_message", text: "Latest request", messageId: "user-2" })], {
        hasOlder: true,
      }),
    );
    const request = chatHistoryPageRequest({ boundary: BOUNDARY, current: timeline, limit: 40 });
    expect(request).toEqual({
      direction: "before",
      cursor: { epoch: "epoch-1", seq: 3 },
      limit: 40,
      projection: "projected",
    });

    const older = applyChatHistoryPage({
      boundary: BOUNDARY,
      current: timeline,
      payload: page(
        [
          entry(1, 1, { type: "user_message", text: "First request", messageId: "user-1" }),
          entry(2, 2, { type: "assistant_message", text: "First reply" }),
        ],
        { hasOlder: false },
      ),
    });
    if (older.kind !== "timeline") throw new Error("Expected a bounded timeline");

    expect(texts([...older.timeline.head, ...older.timeline.tail])).toEqual([
      "First request",
      "First reply",
      "Latest request",
    ]);
    expect(
      chatHistoryPageRequest({ boundary: BOUNDARY, current: older.timeline, limit: 40 }),
    ).toBeNull();
  });
});
