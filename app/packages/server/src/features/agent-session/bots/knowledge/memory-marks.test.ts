import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { BotKnowledgeResult } from "@getpaseo/protocol/bot-knowledge";
import { FileBotsMemoryMarksPersistence, type BotsMemoryMarksPersistence } from "./memory-marks.js";
import {
  BotsKnowledgeService,
  BotsKnowledgeStateSchema,
  type BotsKnowledgeAccess,
  type BotsKnowledgePorts,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

function result<T extends BotKnowledgeResult["type"]>(
  value: BotKnowledgeResult,
  type: T,
): Extract<BotKnowledgeResult, { type: T }> {
  expect(value.type).toBe(type);
  return value as Extract<BotKnowledgeResult, { type: T }>;
}

function memoryStore() {
  const stored = new Map<string, unknown>();
  return {
    stored,
    load: vi.fn(async (owner: string) => structuredClone(stored.get(owner) ?? null)),
    save: vi.fn(async (owner: string, value: unknown) => {
      stored.set(owner, structuredClone(value));
    }),
  };
}

async function fixture(memoryMarks?: BotsMemoryMarksPersistence) {
  const knowledge = memoryStore();
  const marks = memoryStore();
  const invalidateAgent = vi.fn();
  let time = 100;
  const service = new BotsKnowledgeService({
    persistence: knowledge,
    memoryMarks: memoryMarks ?? marks,
    invalidateAgent,
    resolveBinding: async (_access, agentId) => ({
      agentId,
      dotId: "dot",
      spaceIds: ["space"],
      revision: 1,
    }),
    readThreadStamp: async () => ({ epoch: "epoch", sequence: 0 }),
    now: () => ++time,
  } satisfies BotsKnowledgePorts);
  const owner: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async () => true,
  };
  const agent: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId: "agent",
    authorize: async () => true,
  };
  const run = (input: object, access = owner) =>
    service.execute(access, { agentId: "agent", ...input });
  const policy = { research: true, memory: true, learning: false, skillDelivery: false };
  await run({ action: "bind_policy", policy, expectedRevision: 0 });
  const save = async (memoryId: string, expectedRevision = 0, enabled = true) =>
    result(
      await run({
        action: "save_memory",
        memoryId,
        expectedRevision,
        title: "Tone",
        text: "Keep replies short",
        enabled,
      }),
      "memory",
    ).memory;
  const mark = (memoryId: string, expectedRevision: number, change: object, access = owner) =>
    run({ action: "set_memory_mark", memoryId, expectedRevision, ...change }, access);
  const marked = async () =>
    result(await run({ action: "list_memory_marks" }), "memory-marks").marks;
  const snapshot = async (access = owner) =>
    result(await run({ action: "snapshot" }, access), "snapshot").snapshot.memories;
  const recall = async () =>
    result(await run({ action: "recall_memories", query: "short" }, agent), "context").text;
  return {
    knowledge,
    marks,
    agent,
    run,
    save,
    mark,
    marked,
    snapshot,
    recall,
    policy,
    invalidateAgent,
  };
}

describe("Bot memory pins and archive", () => {
  it("stops recalling an archived memory and restores it as it was", async () => {
    const f = await fixture();
    await f.save("a");
    f.invalidateAgent.mockClear();
    await f.mark("a", 1, { archived: true });
    expect(f.invalidateAgent).toHaveBeenCalledWith("agent");
    expect(await f.marked()).toEqual([{ memoryId: "a", pinned: false, archived: true }]);
    expect(await f.snapshot(f.agent)).toEqual([]);
    expect(await f.recall()).not.toContain("Keep replies short");
    // The Owner still sees it, switched off, which is also how an earlier host reads it.
    const [kept] = await f.snapshot();
    expect(kept).toMatchObject({ id: "a", enabled: false, revision: 2, deleted: false });
    expect(BotsKnowledgeStateSchema.safeParse(f.knowledge.stored.get("owner")).success).toBe(true);

    await f.mark("a", 2, { archived: false });
    expect(await f.marked()).toEqual([]);
    expect((await f.snapshot())[0]).toMatchObject({ enabled: true, revision: 3 });
  });

  it("restores a memory that was off as off", async () => {
    const f = await fixture();
    await f.save("a", 0, false);
    await f.mark("a", 1, { archived: true });
    expect(await f.marked()).toEqual([{ memoryId: "a", pinned: false, archived: true }]);
    await f.mark("a", 1, { archived: false });
    expect((await f.snapshot())[0]).toMatchObject({ enabled: false, revision: 1 });
    expect(await f.marked()).toEqual([]);
  });

  it("sorts pinned memories first and lets a pin decide an equal recall match", async () => {
    const f = await fixture();
    await f.save("older");
    await f.save("newer");
    expect((await f.snapshot()).map((row) => row.id)).toEqual(["older", "newer"]);
    const text = await f.recall();
    expect(text.indexOf('"newer"')).toBeLessThan(text.indexOf('"older"'));
    f.knowledge.save.mockClear();
    await f.mark("older", 1, { pinned: true });
    await f.mark("newer", 1, { pinned: false });
    expect(f.knowledge.save).not.toHaveBeenCalled();
    expect((await f.snapshot(f.agent)).map((row) => row.id)).toEqual(["older", "newer"]);
    await f.mark("newer", 1, { pinned: true });
    await f.mark("newer", 1, { pinned: false });
    const pinned = await f.recall();
    expect(pinned.indexOf('"older"')).toBeLessThan(pinned.indexOf('"newer"'));
  });

  it("drops the archive when the memory is switched back on, and unpins when archiving", async () => {
    const f = await fixture();
    await f.save("a");
    await f.mark("a", 1, { pinned: true });
    await f.mark("a", 1, { archived: true });
    expect(await f.marked()).toEqual([{ memoryId: "a", pinned: false, archived: true }]);
    await expect(f.mark("a", 2, { pinned: true })).rejects.toThrow("BOT_KNOWLEDGE_INVALID");
    await f.save("a", 2, true);
    expect(await f.marked()).toEqual([]);
    await f.save("a", 3, false);
    expect(await f.marked()).toEqual([]);
  });

  it("refuses a stale revision, repeats an exact retry and stays the Owner's", async () => {
    const f = await fixture();
    await f.save("a");
    const first = await f.mark("a", 1, { archived: true });
    expect(await f.mark("a", 1, { archived: true })).toEqual(first);
    await expect(f.mark("a", 1, { archived: false })).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
    await expect(f.mark("a", 2, { archived: false }, f.agent)).rejects.toThrow(
      "BOT_KNOWLEDGE_DENIED",
    );
    await expect(f.run({ action: "list_memory_marks" }, f.agent)).rejects.toThrow(
      "BOT_KNOWLEDGE_DENIED",
    );
    await f.run({
      action: "bind_policy",
      policy: { ...f.policy, memory: false },
      expectedRevision: 1,
    });
    await expect(f.mark("a", 2, { archived: false })).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  });

  it("keeps marks in its own file and never lets an unreadable one hide the memories", async () => {
    const directory = await createTempDir("amble-memory-marks-", { cleanup: "manual" });
    try {
      const f = await fixture(new FileBotsMemoryMarksPersistence(directory));
      await f.save("a");
      await f.mark("a", 1, { pinned: true });
      expect(await f.marked()).toEqual([{ memoryId: "a", pinned: true, archived: false }]);
      const [file] = await readdir(directory);
      await writeFile(path.join(directory, file!), "{not json");
      expect(await f.snapshot()).toHaveLength(1);
      await expect(f.marked()).rejects.toThrow("BOT_KNOWLEDGE_UNAVAILABLE");
      await expect(f.mark("a", 1, { pinned: false })).rejects.toThrow("BOT_KNOWLEDGE_UNAVAILABLE");
    } finally {
      await removeTempDir(directory);
    }
  });
});
