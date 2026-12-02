import { afterEach, describe, expect, it, vi } from "vitest";
import { createConversationSearch } from "./index.js";
import type { AgentHistorySearchCandidate } from "../../../server/agent-history-search.js";
import type { AgentTimelineFetchResult } from "../../../server/agent/agent-timeline-store-types.js";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";

function candidate(id: string, title = "Unrelated task"): AgentHistorySearchCandidate {
  return {
    agent: { id, title },
    project: {
      projectName: "Other project",
      workspaceName: "Workspace",
      checkout: { currentBranch: "main" },
    },
  } as AgentHistorySearchCandidate;
}

function snapshot(items: AgentTimelineItem[]): AgentTimelineFetchResult {
  return {
    epoch: "snapshot",
    direction: "tail",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 0, maxSeq: items.length, nextSeq: items.length + 1 },
    hasOlder: true,
    hasNewer: false,
    startSeq: 0,
    endSeq: items.length,
    rows: items.map((item, seq) => ({
      seq,
      item,
      timestamp: "2026-10-16T00:00:00Z",
      seqStart: seq,
      seqEnd: seq,
      sourceSeqRanges: [{ startSeq: seq, endSeq: seq }],
      collapsed: [],
    })),
  };
}

function setup(
  query = "needle",
  limits?: Parameters<typeof createConversationSearch>[0]["limits"],
  signal?: AbortSignal,
) {
  const snapshots = new Map<string, AgentTimelineFetchResult>();
  const denied = new Set<string>();
  const deleted = new Set<string>();
  let active = true;
  const authorize = vi.fn(async (id: string) => !denied.has(id));
  const readRecord = vi.fn(async (id: string) => ({
    provider: "codex",
    cwd: "/approved/project",
    workspaceId: "workspace",
    persistence: { provider: "codex", sessionId: id },
  }));
  const cache = {
    capture: (id: string) => () => !deleted.has(id),
    read: vi.fn(async (id: string) =>
      snapshots.has(id) ? { snapshot: snapshots.get(id)!, cachedAt: "2026-10-16T00:00:00Z" } : null,
    ),
  };
  const search = createConversationSearch({
    query,
    cache,
    readRecord,
    resolveProjectId: async () => "project",
    authorize,
    isActive: () => active,
    limits,
    signal,
  });
  return {
    search,
    snapshots,
    denied,
    deleted,
    authorize,
    readRecord,
    cache,
    deactivate: () => {
      active = false;
    },
  };
}

afterEach(() => vi.useRealTimers());

describe("authorized cached conversation search", () => {
  it("finds only visible user/assistant text and returns bounded labeled context", async () => {
    const h = setup();
    h.snapshots.set(
      "a",
      snapshot([
        { type: "reasoning", text: "needle hidden reasoning" },
        {
          type: "user_message",
          text: `Before ${"context ".repeat(30)}needle${" trailing".repeat(100)}`,
        },
        { type: "assistant_message", text: "needle reply" },
      ]),
    );
    const result = await h.search.match(candidate("a"));
    expect(result?.contentMatch).toMatchObject({
      source: "user",
      cachedAt: "2026-10-16T00:00:00Z",
      timestamp: "2026-10-16T00:00:00Z",
      seq: 1,
    });
    expect(result?.contentMatch?.snippet).toContain("needle");
    expect(result!.contentMatch!.snippet.length).toBeLessThanOrEqual(180);
    expect(result!.contentMatch!.snippet).not.toContain("hidden reasoning");
    expect(h.search.coverage()).toEqual({ status: "partial", truncated: false });
  });

  it("does not match reasoning, tool metadata or errors", async () => {
    const h = setup();
    h.snapshots.set(
      "a",
      snapshot([
        { type: "reasoning", text: "needle" },
        { type: "error", message: "needle" },
        { type: "notification", message: "needle", level: "info" },
        {
          type: "tool_call",
          callId: "call",
          name: "needle",
          status: "completed",
          error: null,
          detail: { type: "plain_text", label: "needle" },
        },
      ]),
    );
    expect(await h.search.match(candidate("a"))).toBeNull();
  });

  it("keeps exact message matching and existing typo-tolerant metadata, including mixed tokens", async () => {
    const h = setup("billing needle");
    h.snapshots.set("a", snapshot([{ type: "assistant_message", text: "There is a needle here" }]));
    expect((await h.search.match(candidate("a", "Billing work")))?.contentMatch?.source).toBe(
      "assistant",
    );
    const direct = setup("ndle");
    direct.snapshots.set("a", snapshot([{ type: "user_message", text: "needle" }]));
    expect(await direct.search.match(candidate("a"))).toBeNull();
    expect(await setup("bulling").search.match(candidate("a", "Billing"))).not.toBeNull();
  });

  it("never reads a denied transcript, even when its metadata matches", async () => {
    const h = setup();
    h.denied.add("a");
    expect(await h.search.match(candidate("a", "needle"))).toBeNull();
    expect(h.readRecord).not.toHaveBeenCalled();
    expect(h.cache.read).not.toHaveBeenCalled();
    expect(h.search.coverage().truncated).toBe(false);
  });

  it("rechecks authorization before the actual cache read after record/project awaits", async () => {
    const h = setup();
    h.readRecord.mockImplementationOnce(async () => {
      h.denied.add("a");
      return {
        provider: "codex",
        cwd: "/approved/project",
        workspaceId: "workspace",
        persistence: { provider: "codex", sessionId: "a" },
      };
    });
    expect(await h.search.match(candidate("a"))).toBeNull();
    expect(h.cache.read).not.toHaveBeenCalled();
  });

  it("rejects revocation during read and rechecks earlier results after other awaits", async () => {
    const h = setup();
    h.snapshots.set("a", snapshot([{ type: "user_message", text: "needle" }]));
    const entry = (await h.search.match(candidate("a")))!;
    h.denied.add("a");
    expect(await h.search.filterCurrent([entry])).toEqual([]);
    const other = setup();
    other.cache.read.mockImplementationOnce(async () => {
      other.denied.add("a");
      return {
        snapshot: snapshot([{ type: "user_message", text: "needle" }]),
        cachedAt: "2026-10-16T00:00:00Z",
      };
    });
    expect(await other.search.match(candidate("a"))).toBeNull();
  });

  it("drops invalidated content-only results but retains metadata without the stale excerpt", async () => {
    const h = setup();
    for (const id of ["a", "b"])
      h.snapshots.set(id, snapshot([{ type: "user_message", text: "needle" }]));
    const a = (await h.search.match(candidate("a")))!;
    const b = (await h.search.match(candidate("b", "needle")))!;
    h.deleted.add("a");
    h.deleted.add("b");
    const current = await h.search.filterCurrent([a, b]);
    expect(current.map((entry) => entry.agent.id)).toEqual(["b"]);
    expect(current[0].contentMatch).toBeUndefined();
  });

  it("fences an identity change between matching and delivery without another transcript read", async () => {
    const h = setup();
    h.snapshots.set("a", snapshot([{ type: "user_message", text: "needle" }]));
    const entry = (await h.search.match(candidate("a")))!;
    h.readRecord.mockResolvedValue({
      provider: "codex",
      cwd: "/approved/project",
      workspaceId: "workspace",
      persistence: { provider: "codex", sessionId: "changed-account" },
    });
    expect(await h.search.filterCurrent([entry])).toEqual([]);
    expect(h.cache.read).toHaveBeenCalledTimes(1);
  });

  it("maps lowercase-expansion offsets back to the original bounded message", async () => {
    const h = setup();
    h.snapshots.set(
      "a",
      snapshot([{ type: "user_message", text: `${"İ".repeat(100)} needle trailing text` }]),
    );
    const entry = await h.search.match(candidate("a"));
    expect(entry!.contentMatch!.snippet).toContain("needle");
    expect(entry!.contentMatch!.snippet.length).toBeLessThanOrEqual(180);
  });

  it("shares read/byte/row budgets across candidates without losing far-old metadata matches", async () => {
    const h = setup("needle", { cacheReads: 1 });
    h.snapshots.set("a", snapshot([{ type: "assistant_message", text: "needle" }]));
    expect(await h.search.match(candidate("a"))).not.toBeNull();
    expect(await h.search.match(candidate("b"))).toBeNull();
    expect(await h.search.match(candidate("far-old", "needle"))).not.toBeNull();
    expect(h.cache.read).toHaveBeenCalledTimes(1);
    expect(h.search.coverage().truncated).toBe(true);
    const bytes = setup("needle", { textBytes: 5 });
    bytes.snapshots.set("a", snapshot([{ type: "user_message", text: "needle" }]));
    expect(await bytes.search.match(candidate("a"))).toBeNull();
    expect(bytes.search.coverage().truncated).toBe(true);
    const rows = setup("needle", { rows: 1 });
    rows.snapshots.set(
      "a",
      snapshot([
        { type: "reasoning", text: "other" },
        { type: "user_message", text: "needle" },
      ]),
    );
    expect(await rows.search.match(candidate("a"))).toBeNull();
    expect(rows.search.coverage().truncated).toBe(true);
  });

  it("bounds waiting on a stalled read and suppresses its eventual completion", async () => {
    vi.useFakeTimers();
    const h = setup("needle", { durationMs: 20 });
    let resolve!: (value: Awaited<ReturnType<typeof h.cache.read>>) => void;
    h.cache.read.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const work = h.search.match(candidate("a"));
    await vi.advanceTimersByTimeAsync(21);
    expect(await work).toBeNull();
    expect(h.search.coverage()).toEqual({ status: "unavailable", truncated: true });
    resolve({
      snapshot: snapshot([{ type: "user_message", text: "needle" }]),
      cachedAt: "2026-10-16T00:00:00Z",
    });
    await vi.runAllTimersAsync();
    expect(h.search.coverage().status).toBe("unavailable");
    expect(await h.search.match(candidate("old", "needle"))).not.toBeNull();
  });

  it("cancels in-flight reads, fences shutdown and releases owned timers", async () => {
    const controller = new AbortController();
    const h = setup();
    const search = createConversationSearch({
      query: "needle",
      cache: { capture: () => () => true, read: () => new Promise(() => {}) },
      readRecord: h.readRecord,
      resolveProjectId: async () => "project",
      authorize: h.authorize,
      isActive: () => true,
      signal: controller.signal,
    });
    const work = search.match(candidate("a"));
    const rejected = expect(work).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await rejected;
    h.deactivate();
    expect(await h.search.match(candidate("a", "needle"))).toBeNull();
  });

  it("retains names with unavailable cache and never claims full-history coverage", async () => {
    const h = setup();
    h.cache.read.mockRejectedValueOnce(new Error("private path/credential"));
    expect(await h.search.match(candidate("a", "needle"))).not.toBeNull();
    expect(h.search.coverage()).toEqual({ status: "unavailable", truncated: false });
  });

  it("bounds a stalled final validation read after a successful content match", async () => {
    vi.useFakeTimers();
    const h = setup();
    h.snapshots.set("a", snapshot([{ type: "user_message", text: "needle" }]));
    const entry = (await h.search.match(candidate("a")))!;
    h.readRecord.mockImplementation(() => new Promise(() => {}));
    let result: unknown;
    // oxlint-disable-next-line promise/always-return -- restored verbatim from the Amble suite
    void h.search.filterCurrent([entry]).then((value) => {
      result = value;
    });
    await vi.advanceTimersByTimeAsync(3_001);
    expect(result).toEqual([]);
    expect(h.search.coverage().truncated).toBe(true);
  });

  it("aborts a stalled final validation authorization immediately", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const h = setup("needle", undefined, controller.signal);
    h.snapshots.set("a", snapshot([{ type: "user_message", text: "needle" }]));
    const entry = (await h.search.match(candidate("a")))!;
    h.authorize.mockImplementation(() => new Promise(() => {}));
    let error: unknown;
    void h.search.filterCurrent([entry]).catch((value) => {
      error = value;
    });
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(error).toMatchObject({ name: "AbortError" });
  });
});
