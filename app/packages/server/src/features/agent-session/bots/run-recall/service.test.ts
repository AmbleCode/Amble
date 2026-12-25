import { describe, expect, it, vi } from "vitest";
import {
  createChordsRunRecall,
  createRunRecallBotAuthority,
  ChordsRunRecallError,
} from "./index.js";
import type { AgentTimelineFetchResult } from "../../../../server/agent/agent-timeline-store-types.js";
import type { AgentTimelineItem } from "../../../../server/agent/agent-sdk-types.js";

function snapshot(items: AgentTimelineItem[]): AgentTimelineFetchResult {
  return {
    epoch: "snapshot",
    direction: "tail",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 0, maxSeq: items.length, nextSeq: items.length + 1 },
    hasOlder: false,
    hasNewer: false,
    startSeq: 0,
    endSeq: items.length,
    rows: items.map((item, seq) => ({
      seq,
      item,
      timestamp: "2026-11-01T00:00:00Z",
      seqStart: seq,
      seqEnd: seq,
      sourceSeqRanges: [{ startSeq: seq, endSeq: seq }],
      collapsed: [],
    })),
  };
}

const BOT = "bot-1";

function setup(options: { requestMs?: number } = {}) {
  const snapshots = new Map<string, AgentTimelineFetchResult>();
  const state = { allowed: true, exists: true, paused: false, runtimeFault: false };
  const assertRuntimeRunning = vi.fn(async () => {
    if (state.paused)
      throw Object.assign(new Error("BOT_RUNTIME_PAUSED"), { code: "BOT_RUNTIME_PAUSED" });
    if (state.runtimeFault) throw new Error("boom");
  });
  const authorizeBot = vi.fn(async (id: string) => id === BOT && state.allowed);
  const cacheRead = vi.fn(async (id: string) =>
    snapshots.has(id) ? { snapshot: snapshots.get(id)!, cachedAt: "2026-11-01T00:00:00Z" } : null,
  );
  const readRecord = vi.fn(async (id: string) => ({
    provider: "codex",
    cwd: "/bot",
    workspaceId: "ws",
    persistence: { provider: "codex", sessionId: id },
  }));
  const recall = createChordsRunRecall({
    authorizeBot,
    assertRuntimeRunning,
    describeBot: async () => (state.exists ? { title: "Research bot" } : null),
    history: {
      cache: { capture: () => () => true, read: cacheRead },
      readRecord,
      resolveProjectId: async () => "project",
    },
    requestMs: options.requestMs,
  });
  return { recall, snapshots, state, authorizeBot, assertRuntimeRunning, cacheRead, readRecord };
}

const turn = (type: "user_message" | "assistant_message", text: string) =>
  ({ type, text }) as AgentTimelineItem;

describe("Chords run recall", () => {
  it("returns an excerpt from the bot's own conversation as untrusted, partial data", async () => {
    const { recall, snapshots } = setup();
    snapshots.set(BOT, snapshot([turn("assistant_message", "We chose the quokka pricing plan.")]));
    const result = await recall.search(BOT, { query: "quokka" });
    expect(result.outcome).toBe("matches");
    expect(result.untrusted).toBe(true);
    expect(result.notice).toMatch(/untrusted/);
    expect(result.coverage.status).toBe("partial");
    expect(result.matches[0]).toMatchObject({ source: "assistant", seq: 0 });
    expect(result.matches[0].excerpt).toContain("quokka");
  });

  it("reports no_matches distinctly and never as complete coverage", async () => {
    const { recall, snapshots } = setup();
    snapshots.set(BOT, snapshot([turn("user_message", "hello there")]));
    const result = await recall.search(BOT, { query: "absent" });
    expect(result.outcome).toBe("no_matches");
    expect(result.coverage).toEqual({ status: "partial", truncated: false });
  });

  it("reports unavailable, not no_matches, when the history cache cannot be read", async () => {
    const { recall } = setup();
    const result = await recall.search(BOT, { query: "quokka" });
    expect(result.outcome).toBe("unavailable");
    expect(result.coverage.status).toBe("unavailable");
    expect(result.matches).toEqual([]);
  });

  it("reports unavailable when the conversation no longer exists", async () => {
    const { recall, state, snapshots } = setup();
    snapshots.set(BOT, snapshot([turn("user_message", "quokka")]));
    state.exists = false;
    expect((await recall.search(BOT, { query: "quokka" })).outcome).toBe("unavailable");
  });

  it("searches only the caller's own id and never reads another conversation", async () => {
    const { recall, snapshots, cacheRead } = setup();
    snapshots.set("other-bot", snapshot([turn("assistant_message", "quokka secret")]));
    snapshots.set(BOT, snapshot([turn("assistant_message", "nothing relevant")]));
    const result = await recall.search(BOT, { query: "quokka" });
    expect(result.matches).toEqual([]);
    expect(cacheRead.mock.calls.every(([id]) => id === BOT)).toBe(true);
  });

  it("rejects model-supplied scope fields", async () => {
    const { recall } = setup();
    await expect(recall.search(BOT, { query: "quokka", botId: "other-bot" })).rejects.toMatchObject(
      { code: "CHORDS_RECALL_INVALID" },
    );
    await expect(recall.search(BOT, { query: "   " })).rejects.toMatchObject({
      code: "CHORDS_RECALL_INVALID",
    });
  });

  it("denies a caller that is not an authorized live bot, before reading history", async () => {
    const { recall, state, cacheRead } = setup();
    state.allowed = false;
    await expect(recall.search(BOT, { query: "quokka" })).rejects.toMatchObject({
      code: "CHORDS_RECALL_DENIED",
    });
    await expect(recall.search("app-only-viewer", { query: "quokka" })).rejects.toBeInstanceOf(
      ChordsRunRecallError,
    );
    expect(cacheRead).not.toHaveBeenCalled();
  });

  it("drops excerpts when authority is revoked during the history read", async () => {
    const { recall, state, snapshots, cacheRead } = setup();
    snapshots.set(BOT, snapshot([turn("assistant_message", "quokka plan")]));
    cacheRead.mockImplementationOnce(async (id: string) => {
      state.allowed = false;
      return { snapshot: snapshots.get(id)!, cachedAt: "2026-11-01T00:00:00Z" };
    });
    await expect(recall.search(BOT, { query: "quokka" })).rejects.toMatchObject({
      code: "CHORDS_RECALL_DENIED",
    });
  });

  it("denies when authority is revoked after the final search step", async () => {
    const { recall, state, snapshots, authorizeBot } = setup();
    snapshots.set(BOT, snapshot([turn("assistant_message", "quokka plan")]));
    let calls = 0;
    const baseline = authorizeBot.getMockImplementation()!;
    authorizeBot.mockImplementation(async (id) => {
      calls += 1;
      // Let the search finish, then revoke so only the last fence can catch it.
      const result = await baseline(id);
      if (calls >= 12) state.allowed = false;
      return result && state.allowed;
    });
    const outcome = await recall.search(BOT, { query: "quokka" }).catch((error) => error);
    expect(outcome).toBeInstanceOf(ChordsRunRecallError);
    expect((outcome as ChordsRunRecallError).code).toBe("CHORDS_RECALL_DENIED");
  });

  it("fails closed with a clear reason while Chords is paused, before any history read", async () => {
    const { recall, state, snapshots, cacheRead, authorizeBot } = setup();
    snapshots.set(BOT, snapshot([turn("assistant_message", "quokka plan")]));
    state.paused = true;
    const outcome = await recall.search(BOT, { query: "quokka" }).catch((error) => error);
    expect(outcome).toBeInstanceOf(ChordsRunRecallError);
    expect((outcome as ChordsRunRecallError).code).toBe("CHORDS_RECALL_PAUSED");
    expect(cacheRead).not.toHaveBeenCalled();
    expect(authorizeBot).not.toHaveBeenCalled();
    // Resuming restores recall without any other change.
    state.paused = false;
    expect((await recall.search(BOT, { query: "quokka" })).outcome).toBe("matches");
  });

  it("drops excerpts when Chords is paused during the history read", async () => {
    const { recall, state, snapshots, cacheRead } = setup();
    snapshots.set(BOT, snapshot([turn("assistant_message", "quokka plan")]));
    cacheRead.mockImplementationOnce(async (id: string) => {
      state.paused = true;
      return { snapshot: snapshots.get(id)!, cachedAt: "2026-11-01T00:00:00Z" };
    });
    await expect(recall.search(BOT, { query: "quokka" })).rejects.toMatchObject({
      code: "CHORDS_RECALL_PAUSED",
    });
  });

  it("treats any other runtime failure as a denial, never as a successful search", async () => {
    const { recall, state, snapshots, cacheRead } = setup();
    snapshots.set(BOT, snapshot([turn("assistant_message", "quokka plan")]));
    state.runtimeFault = true;
    await expect(recall.search(BOT, { query: "quokka" })).rejects.toMatchObject({
      code: "CHORDS_RECALL_DENIED",
    });
    expect(cacheRead).not.toHaveBeenCalled();
  });

  it("is cancellable and returns nothing after cancellation", async () => {
    const { recall, snapshots } = setup();
    snapshots.set(BOT, snapshot([turn("assistant_message", "quokka plan")]));
    const controller = new AbortController();
    controller.abort();
    await expect(recall.search(BOT, { query: "quokka" }, controller.signal)).rejects.toMatchObject({
      code: "CHORDS_RECALL_CANCELLED",
    });
  });

  it("bounds a hung host call by the request budget and reports unavailable", async () => {
    const { recall, snapshots, authorizeBot } = setup({ requestMs: 40 });
    snapshots.set(BOT, snapshot([turn("assistant_message", "quokka plan")]));
    let first = true;
    authorizeBot.mockImplementation(async () => {
      if (first) {
        first = false;
        return true;
      }
      return new Promise<boolean>(() => undefined);
    });
    const result = await recall.search(BOT, { query: "quokka" }).catch((error) => error);
    // A hung authority check can never release results: it ends denied or unavailable.
    if (result instanceof ChordsRunRecallError) expect(result.code).toBe("CHORDS_RECALL_DENIED");
    else expect(result.matches).toEqual([]);
  });

  it("clamps the excerpt size and ignores tool or reasoning rows", async () => {
    const { recall, snapshots } = setup();
    snapshots.set(
      BOT,
      snapshot([
        { type: "reasoning", text: "quokka hidden thought" } as AgentTimelineItem,
        turn("assistant_message", `quokka ${"x".repeat(5000)}`),
      ]),
    );
    const result = await recall.search(BOT, { query: "quokka" });
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].excerpt).not.toContain("hidden thought");
    expect(Buffer.byteLength(result.matches[0].excerpt, "utf8")).toBeLessThanOrEqual(520);
  });
});

it("lets a Bot or a project Coordinator search, and no other agent", async () => {
  const bot = {
    "amble.song.agent.v1": JSON.stringify({
      version: 1,
      dotId: "dot",
      name: "Bot",
      instructions: "Work",
      createdAt: 1,
    }),
  };
  const agents: Record<string, { labels: Record<string, string>; archivedAt?: string }> = {
    bot: { labels: bot },
    coordinator: { labels: {} },
    ordinary: { labels: {} },
    archived: { labels: bot, archivedAt: "2026-01-01T00:00:00.000Z" },
  };
  let granted = true;
  const authority = createRunRecallBotAuthority({
    readAgent: async (id) => agents[id] ?? null,
    isHostBot: async (id) => id === "coordinator",
    authorize: async () => granted,
  });
  expect(await authority("bot")).toBe(true);
  expect(await authority("coordinator")).toBe(true);
  expect(await authority("ordinary")).toBe(false);
  expect(await authority("archived")).toBe(false);
  expect(await authority("missing")).toBe(false);
  granted = false;
  expect(await authority("coordinator")).toBe(false);
});
