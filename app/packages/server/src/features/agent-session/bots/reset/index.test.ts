import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { HostMemory } from "../../../agent-tools/host-memory/store.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { BotsService, type BotsState } from "../bot-sync/service.js";
import { createBotReset } from "./index.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

const bot = (id: string) => ({ id, name: id, instructions: "keep me", spaceId: null });
const chat = (draftId: string, dotId: string, agentId: string | null, serverId = "here") => ({
  draftId,
  dotId,
  pageId: null,
  title: draftId,
  createdAt: 1,
  serverId,
  workspaceId: null,
  agentId,
});
const label = (dotId: string) => ({
  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: dotId,
    instructions: "x",
    createdAt: 1,
  }),
});

async function setup(options: { failArchive?: boolean; unlinked?: boolean; cross?: boolean } = {}) {
  const root = await createTempDir("bot-reset-", { cleanup: "manual" });
  roots.push(root);
  const memory = new HostMemory(path.join(root, "memory"));
  await memory.forBot("a").ownerWrite("memory", { action: "add", content: "likes tea" });
  await memory.forBot("b").ownerWrite("memory", { action: "add", content: "likes coffee" });
  let saved: BotsState = {
    generation: 3,
    document: {
      version: 1,
      bots: [bot("a"), bot("b")],
      spaces: [],
      projects: [],
      chats: [
        chat("a1", "a", "agent-a"),
        chat("a2", "a", "agent-elsewhere", "other"),
        chat("b1", "b", "agent-b"),
        // A link from Bot a to Bot b's conversation must never take that conversation.
        ...(options.cross ? [chat("a3", "a", "agent-b")] : []),
      ],
    } satisfies BotDocument,
  };
  const archived: string[] = [];
  const schedulesDeleted: string[] = [];
  const revoked: string[] = [];
  const warnings: string[] = [];
  const reset = createBotReset({
    warn: (error, botId) => warnings.push(`${botId}: ${(error as Error).message}`),
    serverId: "here",
    directory: path.join(root, "reset-archive"),
    listAgents: async () => [
      { id: "agent-a", labels: {} },
      { id: "agent-b", labels: label("b") },
      // A run of Bot a that no conversation links: it is still Bot a's.
      ...(options.unlinked ? [{ id: "agent-a-run", labels: label("a") }] : []),
    ],
    archiveAgent: async (id) => {
      if (options.failArchive) throw new Error("busy");
      archived.push(id);
    },
    listSchedules: async () =>
      ["agent-a", "agent-b"].map(
        (agentId) => ({ id: `s-${agentId}`, target: { type: "agent", agentId } }) as StoredSchedule,
      ),
    deleteSchedules: async (id) => void schedulesDeleted.push(id),
    goals: { open: async () => [], complete: async () => 0 },
    standing: {
      list: async () => [{ id: "allow-1" }],
      revoke: async (botId) => void revoked.push(botId),
    },
    notes: (botId) => memory.forBot(botId),
    memorySources: { list: async () => [], remove: async () => {} },
  });
  const service = new BotsService(
    {
      load: async () => structuredClone(saved),
      save: async (state) => void (saved = structuredClone(state)),
    },
    undefined,
    undefined,
    reset,
  );
  return {
    root,
    memory,
    service,
    archived,
    schedulesDeleted,
    revoked,
    warnings,
    state: () => saved,
  };
}

const owner = { actor: "owner", current: () => true };

describe("Bot reset", () => {
  it("counts without changing anything", async () => {
    const t = await setup();
    const result = await t.service.execute(owner, { action: "reset_plan", botId: "a" });
    expect(result).toMatchObject({
      type: "reset_plan",
      counts: {
        conversations: 1,
        conversationsKept: 1,
        memoriesFormed: 1,
        schedules: 1,
        standingApprovals: 1,
      },
    });
    expect(t.state().generation).toBe(3);
    expect([t.archived, t.schedulesDeleted, t.revoked]).toEqual([[], [], []]);
  });

  it("moves one Bot's data aside and leaves the Bot and the other Bot alone", async () => {
    const t = await setup();
    const result = await t.service.execute(owner, {
      action: "reset",
      botId: "a",
      expectedGeneration: 3,
    });
    if (result.type !== "reset") throw new Error(result.type);
    expect(t.state().document.bots).toEqual([bot("a"), bot("b")]);
    expect(t.state().document.chats.map((row) => row.draftId)).toEqual(["a2", "b1"]);
    expect(t.archived).toEqual(["agent-a"]);
    expect(t.schedulesDeleted).toEqual(["agent-a"]);
    expect(t.revoked).toEqual(["a"]);
    expect(await t.memory.forBot("a").noteCount()).toBe(0);
    expect(await t.memory.forBot("a").forgottenChats()).toEqual(["agent-a"]);
    expect(await t.memory.forBot("b").noteCount()).toBe(1);
    expect(await readFile(path.join(result.savedTo, "notes", "MEMORY.md"), "utf8")).toContain(
      "likes tea",
    );
    const record = JSON.parse(await readFile(path.join(result.savedTo, "reset.json"), "utf8"));
    expect(record.schedules).toHaveLength(1);
    expect(record.chats.map((row: { draftId: string }) => row.draftId)).toEqual(["a1"]);
  });

  it("takes the Bot's unlinked runs and never another Bot's conversation", async () => {
    const t = await setup({ unlinked: true, cross: true });
    await t.service.execute(owner, { action: "reset", botId: "a", expectedGeneration: 3 });
    expect(t.archived).toEqual(["agent-a", "agent-a-run"]);
    expect(t.schedulesDeleted).not.toContain("agent-b");
  });

  it("refuses anyone but the owner before reading anything", async () => {
    const t = await setup();
    for (const access of [
      null,
      { actor: "agent", current: () => true },
      { actor: "owner", current: () => false },
    ])
      await expect(
        t.service.execute(access, { action: "reset", botId: "a", expectedGeneration: 3 }),
      ).rejects.toThrow("BOTS_DENIED");
    await expect(readdir(path.join(t.root, "reset-archive"))).rejects.toThrow();
    expect(t.state().generation).toBe(3);
  });

  it("keeps the conversation links when a step fails, so it can be run again", async () => {
    const t = await setup({ failArchive: true });
    await expect(
      t.service.execute(owner, { action: "reset", botId: "a", expectedGeneration: 3 }),
    ).rejects.toThrow("BOTS_RESET_FAILED");
    expect(t.state().document.chats).toHaveLength(3);
    expect(await t.memory.forBot("a").noteCount()).toBe(1);
    expect(t.warnings).toEqual(["a: busy"]);
  });
});
