import { expect, test } from "vitest";
import {
  createMemoryConversationSearch,
  searchPastConversations,
  type PastConversationSearchPorts,
} from "./index.js";
import { AgentMemoryError } from "../../knowledge-and-memory/project-lessons/index.js";
import { memoryFixture } from "./memory.fixture.js";
import type { AgentHistorySearchCandidate } from "../../../server/agent-history-search.js";
import type { AgentTimelineFetchResult } from "../../../server/agent/agent-timeline-store-types.js";

function setup() {
  const h = memoryFixture();
  const denied = new Set<string>();
  const readIds: string[] = [];
  const candidate = (id: string) =>
    ({
      agent: { id, title: "Task" },
      project: { projectName: "Project", checkout: { currentBranch: "main" } },
    }) as AgentHistorySearchCandidate;
  const snapshot: AgentTimelineFetchResult = {
    epoch: "epoch",
    direction: "tail",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 1, maxSeq: 1, nextSeq: 2 },
    hasOlder: true,
    hasNewer: false,
    startSeq: 1,
    endSeq: 1,
    rows: [
      {
        seq: 1,
        timestamp: "2026-10-27T00:00:00Z",
        item: { type: "assistant_message", text: "Found the needle in past content." },
        seqStart: 1,
        seqEnd: 1,
        sourceSeqRanges: [{ startSeq: 1, endSeq: 1 }],
        collapsed: [],
      },
    ],
  };
  const ports: PastConversationSearchPorts = {
    listCandidates: async () => ({
      candidates: [candidate("a"), candidate("foreign"), candidate("hidden")],
      truncated: false,
    }),
    authorizeConversation: async (_access, id) => !denied.has(id) && id !== "hidden",
    history: {
      cache: {
        capture: () => () => true,
        read: async (id) => {
          readIds.push(id);
          return { snapshot, cachedAt: "2026-10-27T01:00:00Z" };
        },
      },
      readRecord: async (id) => ({
        provider: "codex",
        cwd: "/approved",
        workspaceId: id === "foreign" ? "foreign" : "workspace",
        persistence: { provider: "codex", sessionId: id },
      }),
      resolveProjectId: async (id) => (id === "foreign" ? "other" : "project"),
    },
    scanContent: h.ports.memoryChanges!.scanContent,
  };
  return { ...h, ports, readIds, denied };
}
test("cache fallback searches content, cites canonical row time, remains partial and never reads another project", async () => {
  const h = setup();
  const result = await searchPastConversations(h.ports, h.access, "needle");
  expect(result.matches).toHaveLength(1);
  expect(result.matches[0]).toMatchObject({
    conversationId: "a",
    timestamp: "2026-10-27T00:00:00Z",
    seq: 1,
  });
  expect(h.readIds).toEqual(["a"]);
  expect(result.coverage).toEqual({ status: "partial", stale: true, truncated: false });
});
test("revocation during recall scanning prevents snippets; absent cache is unavailable", async () => {
  const h = setup();
  h.f.scanHook = () => {
    h.denied.add("a");
  };
  expect((await searchPastConversations(h.ports, h.access, "needle")).matches).toEqual([]);
  h.f.scanHook = undefined;
  h.denied.clear();
  h.ports.history.cache = undefined;
  expect((await searchPastConversations(h.ports, h.access, "needle")).coverage.status).toBe(
    "unavailable",
  );
});
test("disabled FTS keeps the authorized cache fallback; a permission denial never falls back", async () => {
  const h = setup();
  const disabled = createMemoryConversationSearch({
    cache: h.ports,
    index: {
      search: async () => {
        throw new AgentMemoryError("CONSENT_REQUIRED");
      },
    },
  });
  expect((await disabled(h.access, "needle")).matches).toHaveLength(1);
  h.readIds.length = 0;
  const denied = createMemoryConversationSearch({
    cache: h.ports,
    index: {
      search: async () => {
        throw new AgentMemoryError("DENIED");
      },
    },
  });
  await expect(denied(h.access, "needle")).rejects.toThrow("DENIED");
  expect(h.readIds).toEqual([]);
});
