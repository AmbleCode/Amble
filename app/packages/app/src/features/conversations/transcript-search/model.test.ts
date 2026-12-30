import { describe, expect, it, vi } from "vitest";
import type { TranscriptSearchPayload } from "@getpaseo/protocol/transcript-search";
import { citeExcerpt, highlightRuns, searchHosts, type TranscriptHost } from "./model";

function payload(ids: string[]): TranscriptSearchPayload {
  return {
    requestId: "r",
    results: ids.map((agentId, index) => ({
      agentId,
      title: agentId,
      provider: "claude",
      workspaceId: null,
      projectId: null,
      projectName: null,
      archivedAt: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
      matchCount: 1,
      matches: [
        {
          seq: 1,
          role: "user",
          timestamp: `2026-01-0${index + 1}T00:00:00.000Z`,
          snippet: "x",
          highlights: [],
        },
      ],
    })),
    coverage: { chats: 1, searched: 1, pending: 0, withoutMessages: 0, truncated: false },
    projects: [],
    providers: ["claude"],
    error: null,
  };
}

const host = (serverId: string, extra: Partial<TranscriptHost> = {}): TranscriptHost => ({
  serverId,
  name: serverId,
  supported: true,
  client: { searchTranscripts: vi.fn(async () => payload([`${serverId}1`, `${serverId}2`])) },
  ...extra,
});

describe("searching computers", () => {
  it("names the computers it could not search and never asks an older one", async () => {
    const old = vi.fn();
    const answer = await searchHosts(
      [
        host("here"),
        host("away", { client: null }),
        host("old", { supported: false, client: { searchTranscripts: old } }),
        host("broken", {
          client: { searchTranscripts: vi.fn().mockRejectedValue(new Error("no")) },
        }),
      ],
      { query: "q", mode: "words" },
    );
    expect(answer.hosts.map((entry) => entry.state)).toEqual([
      "searched",
      "offline",
      "outdated",
      "failed",
    ]);
    expect(old).not.toHaveBeenCalled();
  });

  it("takes turns between computers for relevance and uses time for newest", async () => {
    const hosts = [host("a"), host("b")];
    const best = await searchHosts(hosts, { query: "q", mode: "words" });
    expect(best.chats.map((chat) => chat.agentId)).toEqual(["a1", "b1", "a2", "b2"]);
    const newest = await searchHosts(hosts, { query: "q", mode: "words", sort: "recent" });
    expect(newest.chats.map((chat) => chat.agentId)).toEqual(["a2", "b2", "a1", "b1"]);
  });

  it("cites an excerpt and splits its highlights", () => {
    expect(citeExcerpt("From “T” (Mac, message 4):", "the text")).toBe(
      "> From “T” (Mac, message 4):\n> the text\n",
    );
    expect(highlightRuns("one two three", [[4, 7]]).map((run) => [run.text, run.marked])).toEqual([
      ["one ", false],
      ["two", true],
      [" three", false],
    ]);
  });
});
