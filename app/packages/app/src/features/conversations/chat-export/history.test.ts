import { describe, expect, it, vi } from "vitest";
import { fetchChatHistory, type ChatExportClient } from "./history";

const agent = { id: "a1", title: "Chat" };
function entry(seq: number) {
  return {
    seqStart: seq,
    seqEnd: seq,
    timestamp: "2026-12-15T00:00:00Z",
    item: { type: "assistant_message", text: `m${seq}` },
  };
}
function page(seqs: number[], hasOlder: boolean, over: object = {}) {
  return {
    agent,
    epoch: "e1",
    entries: seqs.map(entry),
    hasOlder,
    startCursor: seqs.length ? { epoch: "e1", seq: seqs[0] } : null,
    error: null,
    gap: false,
    staleCursor: false,
    reset: false,
    ...over,
  };
}
function client(pages: object[]) {
  const fetchAgentTimeline = vi.fn();
  for (const value of pages) fetchAgentTimeline.mockResolvedValueOnce(value);
  return { fetchAgentTimeline } as unknown as ChatExportClient & {
    fetchAgentTimeline: typeof fetchAgentTimeline;
  };
}

const seqsFrom = (first: number) => Array.from({ length: 200 }, (_, offset) => first + offset);

describe("fetchChatHistory", () => {
  it("walks a long history back to its first message, oldest first", async () => {
    const pages = Array.from({ length: 30 }, (_, index) => {
      const first = (29 - index) * 200;
      return page(seqsFrom(first), index < 29);
    });
    const source = client(pages);
    const { entries } = await fetchChatHistory(source, "a1");
    expect(entries.map((row) => row.seqStart)).toEqual(Array.from({ length: 6000 }, (_, i) => i));
    expect(source.fetchAgentTimeline).toHaveBeenNthCalledWith(1, "a1", {
      direction: "tail",
      limit: 200,
      projection: "projected",
    });
    expect(source.fetchAgentTimeline).toHaveBeenNthCalledWith(2, "a1", {
      direction: "before",
      cursor: { epoch: "e1", seq: 5800 },
      limit: 200,
      projection: "projected",
    });
  });

  it("keeps one copy of an entry that two pages share", async () => {
    const source = client([page([2, 3], true), page([1, 2], false)]);
    const { entries } = await fetchChatHistory(source, "a1");
    expect(entries.map((row) => row.seqStart)).toEqual([1, 2, 3]);
  });

  it.each([
    ["a host error", [page([1], false, { error: "boom" })], "boom"],
    ["a gap", [page([1], false, { gap: true })], "CHAT_EXPORT_HISTORY_CHANGED"],
    ["a stale cursor", [page([1], false, { staleCursor: true })], "CHAT_EXPORT_HISTORY_CHANGED"],
    [
      "history replaced between pages",
      [page([5], true), page([1], false, { epoch: "e2" })],
      "CHAT_EXPORT_HISTORY_CHANGED",
    ],
    [
      "a cursor that does not move",
      [page([5], true), page([5], true)],
      "CHAT_EXPORT_HISTORY_STALLED",
    ],
    ["a missing chat", [page([], false, { agent: null })], "CHAT_EXPORT_NOT_FOUND"],
  ])("fails on %s instead of saving part of a chat", async (_name, pages, message) => {
    await expect(fetchChatHistory(client(pages), "a1")).rejects.toThrow(message);
  });
});
