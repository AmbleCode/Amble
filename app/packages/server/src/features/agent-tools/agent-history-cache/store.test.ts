import * as fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FetchAgentTimelineResponseMessageSchema } from "@getpaseo/protocol/messages";
import { validateWSOutboundMessage } from "@getpaseo/protocol/validation/ws-outbound";
import { createAgentHistoryCache, type AgentHistoryCacheIdentity } from "./index.js";
import type { AgentTimelineFetchResult } from "../../../server/agent/agent-timeline-store-types.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const identity: AgentHistoryCacheIdentity = {
  provider: "codex",
  nativeHandle: "thread",
  providerHome: "/private/home",
  workspaceId: "workspace",
  projectId: "project",
  cwd: "/project",
};
function snapshot(count = 1, text = "hello"): AgentTimelineFetchResult {
  return {
    epoch: "epoch",
    direction: "tail",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 1, maxSeq: count, nextSeq: count + 1 },
    hasOlder: false,
    hasNewer: false,
    startSeq: 1,
    endSeq: count,
    rows: Array.from({ length: count }, (_, index) => ({
      seq: index + 1,
      seqStart: index + 1,
      seqEnd: index + 1,
      timestamp: "2026-10-07T00:00:00Z",
      sourceSeqRanges: [{ startSeq: index + 1, endSeq: index + 1 }],
      collapsed: ["identity"],
      item: { type: "assistant_message", text },
    })),
  };
}
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}
function deniedCleanup() {
  return Object.assign(new Error("Injected cache filesystem denial"), { code: "EACCES" });
}
function expectValidTimeline(page: AgentTimelineFetchResult) {
  const message = {
    type: "fetch_agent_timeline_response",
    payload: {
      requestId: "cached-history",
      agentId: "agent",
      agent: null,
      ...page,
      projection: "projected",
      startCursor: null,
      endCursor: null,
      cached: true,
      cachedAt: "2026-10-10T00:00:00.000Z",
      entries: page.rows.map((row) => ({ ...row, provider: "codex" })),
      error: null,
    },
  };
  expect(FetchAgentTimelineResponseMessageSchema.safeParse(message).success).toBe(true);
  expect(validateWSOutboundMessage({ type: "session", message }).success).toBe(true);
}
describe("disposable host history cache", () => {
  let directory: string;
  beforeEach(async () => {
    directory = await createTempDir("amble-history-cache-", { cleanup: "manual" });
  });
  afterEach(async () => {
    await removeTempDir(directory);
  });
  it("prunes expired snapshots without a read or write", async () => {
    let time = 1000;
    const cache = createAgentHistoryCache({ directory, now: () => time, ttlMs: 100 });
    await cache.put("agent", identity, snapshot());
    expect(await fs.readdir(directory)).toHaveLength(1);
    time = 1100;
    await cache.prune();
    expect(await fs.readdir(directory)).toEqual([]);
    await cache.dispose();
  });
  it("reopens durable snapshots without mutating provider identity or snapshot", async () => {
    const cache = createAgentHistoryCache({ directory });
    const source = snapshot();
    await cache.put("agent", identity, source);
    await cache.flush();
    await cache.dispose();
    const reopened = createAgentHistoryCache({ directory });
    expect((await reopened.read("agent", identity))?.snapshot).toEqual(source);
    expect(
      await fs.readFile(path.join(directory, (await fs.readdir(directory))[0]), "utf8"),
    ).not.toContain("/private/home");
    await reopened.dispose();
  });
  it.each(["running", "completed", "failed", "canceled"] as const)(
    "keeps cached %s tools valid on the wire without retaining private details",
    async (status) => {
      const source = snapshot();
      source.rows[0].item = {
        type: "tool_call",
        callId: "call",
        name: "shell",
        detail: { type: "unknown", input: "SECRET_INPUT", output: "SECRET_OUTPUT" },
        ...(status === "failed"
          ? { status, error: { message: "SECRET_ERROR" } }
          : { status, error: null }),
      };
      const original = structuredClone(source);
      const cache = createAgentHistoryCache({ directory });
      await cache.put("agent", identity, source);
      await cache.dispose();
      const serialized = await fs.readFile(
        path.join(directory, (await fs.readdir(directory))[0]),
        "utf8",
      );
      expect(serialized).not.toContain("SECRET");
      const reopened = createAgentHistoryCache({ directory });
      try {
        const page = (await reopened.read("agent", identity))!.snapshot;
        expectValidTimeline(page);
        expect(page.rows[0].item).toMatchObject({ type: "tool_call", status });
        expect(source).toEqual(original);
      } finally {
        await reopened.dispose();
      }
    },
  );
  it("repairs pre-fix failed-tool placeholders when reopening an existing snapshot", async () => {
    const source = snapshot(2);
    source.rows[0].item = {
      type: "tool_call",
      callId: "old-failed-call",
      name: "shell",
      status: "failed",
      error: "SECRET_ERROR",
      detail: { type: "shell", command: "SECRET_COMMAND" },
    };
    const cache = createAgentHistoryCache({ directory });
    await cache.put("agent", identity, source);
    await cache.dispose();
    const file = path.join(directory, (await fs.readdir(directory))[0]);
    const saved = JSON.parse(await fs.readFile(file, "utf8"));
    saved.snapshot.rows[0].item.error = null;
    await fs.writeFile(file, JSON.stringify(saved));
    const reopened = createAgentHistoryCache({ directory });
    try {
      const page = (await reopened.read("agent", identity))!.snapshot;
      expectValidTimeline(page);
      expect(page.rows).toHaveLength(2);
      expect(page.rows[0]).toMatchObject({
        seqStart: 1,
        seqEnd: 1,
        item: { type: "tool_call", status: "failed", error: expect.any(String) },
      });
      expect(page.rows[1].item).toEqual(source.rows[1].item);
      expect(page.window).toEqual(source.window);
      expect(JSON.stringify(page)).not.toContain("SECRET");
    } finally {
      await reopened.dispose();
    }
  });
  it.each(["provider", "nativeHandle", "providerHome", "workspaceId", "projectId", "cwd"] as const)(
    "denies mismatched %s",
    async (field) => {
      const cache = createAgentHistoryCache({ directory });
      await cache.put("agent", identity, snapshot());
      expect(await cache.read("agent", { ...identity, [field]: "different" })).toBeNull();
      expect(await fs.readdir(directory)).toEqual([]);
      await cache.dispose();
    },
  );
  it("expires from saved time even after reads and cleans startup debris", async () => {
    let time = 1000;
    const cache = createAgentHistoryCache({ directory, now: () => time, ttlMs: 100 });
    await cache.put("agent", identity, snapshot());
    time = 1099;
    expect(await cache.read("agent", identity)).not.toBeNull();
    await cache.dispose();
    await fs.writeFile(path.join(directory, `${"a".repeat(64)}.dead.tmp`), "partial");
    await fs.writeFile(path.join(directory, `${"b".repeat(64)}.json`), "broken");
    time = 1100;
    const reopened = createAgentHistoryCache({ directory, now: () => time, ttlMs: 100 });
    expect(await reopened.read("agent", identity)).toBeNull();
    expect(await fs.readdir(directory)).toEqual([]);
    await reopened.dispose();
  });
  it.each(["version", "shape", "future"])("rejects %s disk data", async (defect) => {
    const cache = createAgentHistoryCache({ directory });
    await cache.put("agent", identity, snapshot());
    await cache.dispose();
    const file = path.join(directory, (await fs.readdir(directory))[0]);
    const data = JSON.parse(await fs.readFile(file, "utf8"));
    if (defect === "version") data.version = 99;
    if (defect === "shape") data.snapshot.rows[0].seqEnd = -1;
    if (defect === "future") data.savedAt = Date.now() + 100000;
    await fs.writeFile(file, JSON.stringify(data));
    const reopened = createAgentHistoryCache({ directory });
    expect(await reopened.read("agent", identity)).toBeNull();
    await reopened.dispose();
  });
  it("bounds tail rows and bytes, keeps original window, and cannot traverse by ID", async () => {
    const cache = createAgentHistoryCache({ directory, maxItems: 200, maxEntryBytes: 3000 });
    await cache.put("../../../escape", identity, snapshot(250, "x".repeat(300)));
    const result = (await cache.read("../../../escape", identity))!.snapshot;
    expect(result.rows.length).toBeLessThan(200);
    expect(result.rows.at(-1)?.seq).toBe(250);
    expect(result.hasOlder).toBe(true);
    expect(result.window.maxSeq).toBe(250);
    expect(result.startSeq).toBe(result.rows[0].seqStart);
    expect(result.endSeq).toBe(250);
    const names = await fs.readdir(directory);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^[a-f0-9]{64}\.json$/);
    expect((await fs.stat(path.join(directory, names[0]))).size).toBeLessThanOrEqual(3000);
    await cache.dispose();
  });
  it("evicts global LRU including after process reopen", async () => {
    let time = Date.now();
    const cache = createAgentHistoryCache({ directory, now: () => time, maxBytes: 1300 });
    await cache.put("old", identity, snapshot());
    time += 10;
    await cache.put("recent", identity, snapshot());
    time += 10;
    await cache.read("old", identity);
    await cache.dispose();
    const reopened = createAgentHistoryCache({ directory, now: () => time, maxBytes: 1300 });
    time += 10;
    await reopened.put("new", identity, snapshot());
    expect(await reopened.read("recent", identity)).toBeNull();
    expect(await reopened.read("old", identity)).not.toBeNull();
    expect(await reopened.read("new", identity)).not.toBeNull();
    const sizes = await Promise.all(
      (await fs.readdir(directory)).map(
        async (name) => (await fs.stat(path.join(directory, name))).size,
      ),
    );
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1300);
    await reopened.dispose();
  });
  it("strips attachment bytes, arbitrary metadata and raw tool/plugin payloads", async () => {
    const source = snapshot(3);
    source.rows[0].item = {
      type: "user_message",
      text: "question",
      images: [{ data: "SECRET_IMAGE", mimeType: "image/png" }],
      attachments: [],
    };
    source.rows[1].item = {
      type: "tool_call",
      callId: "call",
      name: "shell",
      status: "failed",
      error: "SECRET_ERROR",
      detail: { type: "unknown", input: "SECRET_INPUT", output: "SECRET_OUTPUT" },
      metadata: { secret: "SECRET_METADATA" },
    };
    source.rows[2].item = {
      type: "plugin",
      id: "id",
      pluginId: "plugin",
      kind: "custom",
      version: 1,
      data: "SECRET_PLUGIN",
    };
    const cache = createAgentHistoryCache({ directory });
    await cache.put("agent", identity, source);
    const serialized = await fs.readFile(
      path.join(directory, (await fs.readdir(directory))[0]),
      "utf8",
    );
    expect(serialized).not.toContain("SECRET");
    const result = (await cache.read("agent", identity))!.snapshot;
    expect(result.rows).toHaveLength(3);
    expect(result.startSeq).toBe(1);
    expect(result.endSeq).toBe(3);
    expect(source.rows[0].item).toHaveProperty("images");
    await cache.dispose();
  });
  it.each(["delete", "dispose"] as const)(
    "fences a write blocked in filesystem on %s",
    async (operation) => {
      const entered = gate();
      const blocked = gate();
      const cache = createAgentHistoryCache({
        directory,
        filesystem: {
          ...fs,
          writeFile: async (...args: Parameters<typeof fs.writeFile>) => {
            entered.release();
            await blocked.promise;
            return fs.writeFile(...args);
          },
        },
      });
      const put = cache.put("agent", identity, snapshot());
      await entered.promise;
      const removal = operation === "delete" ? cache.delete("agent") : cache.dispose();
      blocked.release();
      await Promise.all([put, removal]);
      expect(await fs.readdir(directory)).toEqual([]);
      if (operation === "delete") {
        expect(await cache.read("agent", identity)).toBeNull();
        await cache.put("agent", identity, snapshot());
        expect(await cache.read("agent", identity)).not.toBeNull();
        await cache.dispose();
      } else await expect(cache.read("agent", identity)).rejects.toThrow("DISPOSED");
    },
  );
  it("fences read-vs-delete after disk read begins", async () => {
    const initial = createAgentHistoryCache({ directory });
    await initial.put("agent", identity, snapshot());
    await initial.dispose();
    const entered = gate();
    const blocked = gate();
    let reads = 0;
    const cache = createAgentHistoryCache({
      directory,
      filesystem: {
        ...fs,
        readFile: (async (...args: Parameters<typeof fs.readFile>) => {
          if (++reads === 2) {
            entered.release();
            await blocked.promise;
          }
          return fs.readFile(...args);
        }) as typeof fs.readFile,
      },
    });
    const read = cache.read("agent", identity);
    await entered.promise;
    const deletion = cache.delete("agent");
    blocked.release();
    expect(await read).toBeNull();
    await deletion;
    expect(await fs.readdir(directory)).toEqual([]);
    await cache.dispose();
  });
  it("capture invalidates synchronously on delete and never revives after rewrite", async () => {
    const cache = createAgentHistoryCache({ directory });
    await cache.put("agent", identity, snapshot());
    const valid = cache.capture("agent");
    const other = cache.capture("other");
    expect(valid()).toBe(true);
    const saved = await cache.read("agent", identity);
    expect(saved).not.toBeNull();
    const deletion = cache.delete("agent");
    expect(valid()).toBe(false);
    expect(other()).toBe(true);
    const next = cache.capture("agent");
    expect(next()).toBe(true);
    await deletion;
    await cache.put("agent", identity, snapshot());
    expect(valid()).toBe(false);
    expect(next()).toBe(true);
    await cache.dispose();
    expect(next()).toBe(false);
    expect(other()).toBe(false);
  });
  it("capture becomes false before disposal waits for outstanding filesystem work", async () => {
    const entered = gate();
    const blocked = gate();
    const cache = createAgentHistoryCache({
      directory,
      filesystem: {
        ...fs,
        writeFile: async (...args: Parameters<typeof fs.writeFile>) => {
          entered.release();
          await blocked.promise;
          return fs.writeFile(...args);
        },
      },
    });
    const valid = cache.capture("agent");
    const write = cache.put("agent", identity, snapshot());
    await entered.promise;
    const disposal = cache.dispose();
    expect(valid()).toBe(false);
    expect(cache.capture("agent")()).toBe(false);
    blocked.release();
    await Promise.all([write, disposal]);
    expect(valid()).toBe(false);
    expect(await fs.readdir(directory)).toEqual([]);
  });
  it("keeps failed deletion unreadable across new reads, restart and cleanup recovery", async () => {
    let deny = true;
    const filesystem = {
      ...fs,
      unlink: async (target: Parameters<typeof fs.unlink>[0]) => {
        if (deny && String(target).endsWith(".json")) throw deniedCleanup();
        await fs.unlink(target);
      },
    };
    const cache = createAgentHistoryCache({ directory, filesystem });
    await cache.put("agent", identity, snapshot(1, "pre-invalidation"));
    await cache.put("other", identity, snapshot(1, "unrelated"));
    await expect(cache.delete("agent")).rejects.toHaveProperty("code", "EACCES");
    // This captures the new generation, rather than an old in-flight read.
    expect(cache.capture("agent")()).toBe(true);
    expect(await cache.read("agent", identity)).toBeNull();
    expect((await cache.read("other", identity))?.snapshot.rows[0].item).toMatchObject({
      text: "unrelated",
    });
    expect((await fs.readdir(directory)).filter((name) => name.endsWith(".deleted"))).toHaveLength(
      1,
    );
    await cache.dispose();

    const reopened = createAgentHistoryCache({ directory, filesystem });
    expect(await reopened.read("agent", identity)).toBeNull();
    expect(await reopened.read("other", identity)).not.toBeNull();
    await expect(reopened.prune()).rejects.toHaveProperty("code", "EACCES");
    expect(await reopened.read("agent", identity)).toBeNull();
    deny = false;
    await reopened.prune();
    expect((await fs.readdir(directory)).some((name) => name.endsWith(".deleted"))).toBe(false);
    expect(await reopened.read("agent", identity)).toBeNull();
    await reopened.put("agent", identity, snapshot(1, "authoritative recovery"));
    expect((await reopened.read("agent", identity))?.snapshot.rows[0].item).toMatchObject({
      text: "authoritative recovery",
    });
    await reopened.dispose();
    const recovered = createAgentHistoryCache({ directory });
    expect((await recovered.read("agent", identity))?.snapshot.rows[0].item).toMatchObject({
      text: "authoritative recovery",
    });
    await recovered.dispose();
  });
  it.each(["rename", "utimes"] as const)(
    "retains durable invalidation after a failed %s replacement until a successful put",
    async (operation) => {
      let failReplacement = false;
      const cache = createAgentHistoryCache({
        directory,
        filesystem: {
          ...fs,
          unlink: async (target) => {
            if (String(target).endsWith(".json")) throw deniedCleanup();
            await fs.unlink(target);
          },
          rename: async (...args) => {
            if (failReplacement && operation === "rename") throw deniedCleanup();
            await fs.rename(...args);
          },
          utimes: async (...args) => {
            if (failReplacement && operation === "utimes") throw deniedCleanup();
            await fs.utimes(...args);
          },
        },
      });
      await cache.put("agent", identity, snapshot(1, "old"));
      await expect(cache.delete("agent")).rejects.toHaveProperty("code", "EACCES");
      failReplacement = true;
      await expect(
        cache.put("agent", identity, snapshot(1, "failed replacement")),
      ).rejects.toHaveProperty("code", "EACCES");
      expect(await cache.read("agent", identity)).toBeNull();
      expect((await fs.readdir(directory)).some((name) => name.endsWith(".deleted"))).toBe(true);
      failReplacement = false;
      await cache.put("agent", identity, snapshot(1, "current authoritative replacement"));
      expect((await cache.read("agent", identity))?.snapshot.rows[0].item).toMatchObject({
        text: "current authoritative replacement",
      });
      expect((await fs.readdir(directory)).some((name) => name.endsWith(".deleted"))).toBe(false);
      await cache.dispose();
    },
  );
  it("a stale blocked write cannot reopen history after failed deletion", async () => {
    const entered = gate();
    const blocked = gate();
    let blockWrite = false;
    const cache = createAgentHistoryCache({
      directory,
      filesystem: {
        ...fs,
        writeFile: async (...args) => {
          if (blockWrite && String(args[0]).endsWith(".tmp")) {
            entered.release();
            await blocked.promise;
          }
          await fs.writeFile(...args);
        },
        unlink: async (target) => {
          if (String(target).endsWith(".json")) throw deniedCleanup();
          await fs.unlink(target);
        },
      },
    });
    await cache.put("agent", identity, snapshot(1, "old"));
    blockWrite = true;
    const write = cache.put("agent", identity, snapshot(1, "stale queued history"));
    await entered.promise;
    const deletion = cache.delete("agent");
    const rejected = expect(deletion).rejects.toHaveProperty("code", "EACCES");
    blocked.release();
    await write;
    await rejected;
    expect(await cache.read("agent", identity)).toBeNull();
    expect((await fs.readdir(directory)).some((name) => name.endsWith(".deleted"))).toBe(true);
    blockWrite = false;
    await cache.put("agent", identity, snapshot(1, "current"));
    expect((await cache.read("agent", identity))?.snapshot.rows[0].item).toMatchObject({
      text: "current",
    });
    await cache.dispose();
  });
  it("an oversized replacement cannot clear failed deletion admission", async () => {
    const cache = createAgentHistoryCache({
      directory,
      maxEntryBytes: 1000,
      filesystem: {
        ...fs,
        unlink: async (target) => {
          if (String(target).endsWith(".json")) throw deniedCleanup();
          await fs.unlink(target);
        },
      },
    });
    await cache.put("agent", identity, snapshot());
    await expect(cache.delete("agent")).rejects.toHaveProperty("code", "EACCES");
    await expect(
      cache.put("agent", identity, snapshot(1, "x".repeat(2000))),
    ).rejects.toHaveProperty("code", "EACCES");
    expect(await cache.read("agent", identity)).toBeNull();
    expect((await fs.readdir(directory)).some((name) => name.endsWith(".deleted"))).toBe(true);
    await cache.dispose();
  });
  it("denies symlink files without touching their target", async () => {
    const cache = createAgentHistoryCache({ directory });
    await cache.put("agent", identity, snapshot());
    await cache.dispose();
    const file = path.join(directory, (await fs.readdir(directory))[0]);
    const target = path.join(directory, "canonical-provider-history");
    await fs.rename(file, target);
    try {
      await fs.symlink(target, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EPERM") return;
      throw error;
    }
    const reopened = createAgentHistoryCache({ directory });
    expect(await reopened.read("agent", identity)).toBeNull();
    expect(await fs.readFile(target, "utf8")).toContain("hello");
    await reopened.dispose();
  });
});
