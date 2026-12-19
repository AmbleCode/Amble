import { expect, test, vi } from "vitest";
import type { BotCapabilityPolicy, BotDocument } from "@getpaseo/protocol/bots";
import type { BotKnowledgePolicy } from "@getpaseo/protocol/bot-knowledge";
import { BotsKnowledgeService, type BotsKnowledgeAccess } from "../knowledge/index.js";
import { BotsPagesService } from "../pages/index.js";
import { createCapabilityFollow } from "./index.js";

/**
 * The owner's 2026-12-19 report: Bots with Memories, Research and Learning switched on, whose chats
 * were refused every one of them with BOT_KNOWLEDGE_DENIED.
 */
const CHAT = "agent-rimuru";
const SECOND_CHAT = "agent-rimuru-scheduled";
const OTHER = "agent-furina";
const ON: BotCapabilityPolicy = {
  research: true,
  memory: true,
  connectedApps: true,
  learning: true,
};
const OFF: BotCapabilityPolicy = {
  research: false,
  memory: false,
  connectedApps: false,
  learning: false,
};
const bot = (id: string, policy?: BotCapabilityPolicy) => ({
  id,
  name: id,
  instructions: "",
  spaceId: null,
  ...(policy ? { policy } : {}),
});
const documentOf = (...bots: ReturnType<typeof bot>[]): BotDocument => ({
  version: 1,
  bots,
  spaces: [],
  projects: [],
  chats: [],
});

async function fixture(
  options: { document?: BotDocument; defaults?: BotCapabilityPolicy | null } = {},
) {
  let document = options.document ?? documentOf(bot("rimuru", ON), bot("furina"));
  let defaults = options.defaults === undefined ? ON : options.defaults;
  const archived = new Set<string>();
  const ownGrants = new Set<string>();
  const memory = () => {
    let saved: unknown = null;
    return {
      load: async () => structuredClone(saved) as never,
      save: async (_owner: string, state: unknown) => {
        saved = structuredClone(state);
      },
    };
  };
  const pages = new BotsPagesService({ persistence: memory() });
  const owner: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async (agentId) => !archived.has(agentId),
  };
  const bindingOf = async (agentId: string) => {
    const listed = await pages.execute(owner, { action: "list_bindings" });
    if (listed.type !== "bindings") throw new Error("unexpected");
    return listed.bindings.find((row) => row.agentId === agentId) ?? null;
  };
  const knowledge = new BotsKnowledgeService({
    persistence: memory(),
    resolveBinding: (_access, agentId) => bindingOf(agentId),
    readThreadStamp: async () => ({ epoch: "e", sequence: 4 }),
  });
  const diagnose = vi.fn();
  const follow = createCapabilityFollow({
    pages,
    knowledge,
    access: owner,
    document: async () => structuredClone(document),
    defaults: async () => defaults,
    hasOwnGrant: async (agentId) => ownGrants.has(agentId),
    diagnose,
  });
  for (const spaceId of ["space-1", "space-2"])
    await pages.execute(owner, { action: "link_space", spaceId, name: spaceId, description: "" });
  const giveSpaces = async (agentId: string, dotId: string, spaceIds: string[]) =>
    pages.execute(owner, {
      action: "bind_agent",
      agentId,
      dotId,
      spaceIds,
      defaultSpaceId: null,
      mode: "write",
      expectedRevision: (await bindingOf(agentId))?.revision ?? 0,
    });
  const policyOf = async (agentId: string) => {
    const read = await knowledge.execute(owner, { action: "snapshot", agentId });
    return read.type === "snapshot" ? (read.snapshot.binding?.policy ?? null) : null;
  };
  const bindingRevision = async (agentId: string) => {
    const read = await knowledge.execute(owner, { action: "snapshot", agentId });
    return read.type === "snapshot" ? (read.snapshot.binding?.revision ?? 0) : 0;
  };
  return {
    follow,
    diagnose,
    archived,
    ownGrants,
    giveSpaces,
    policyOf,
    bindingRevision,
    setPolicy: async (agentId: string, policy: BotKnowledgePolicy) =>
      knowledge.execute(owner, {
        action: "bind_policy",
        agentId,
        expectedRevision: await bindingRevision(agentId),
        policy,
      }),
    remember: (agentId: string) =>
      knowledge.execute(owner, {
        action: "save_memory",
        agentId,
        memoryId: "colour",
        expectedRevision: 0,
        title: "Colour",
        text: "The colour is teal",
        enabled: true,
      }),
    /** What the Bot itself gets. */
    recall: async (agentId: string) => {
      const asBot = { ...owner, actor: "agent" as const, agentId };
      const read = await knowledge.execute(asBot, { action: "snapshot", agentId });
      return read.type === "snapshot" ? read.snapshot.memories.map((row) => row.text) : [];
    },
    ownerSaves: async (next: BotDocument) => {
      const previous = document;
      document = next;
      await follow.afterOwnerSave(previous, next);
    },
    setDefaults: async (next: BotCapabilityPolicy) => {
      const previous = defaults;
      defaults = next;
      await follow.afterDefaults(previous, next);
    },
  };
}
const granted = { research: true, memory: true, learning: true, skillDelivery: false };
const nothing = { research: false, memory: false, learning: false, skillDelivery: false };

test("host start gives every chat of the Bot what its switches allow, and no other Bot's", async () => {
  const f = await fixture();
  await f.giveSpaces(CHAT, "rimuru", ["space-1"]);
  await f.giveSpaces(SECOND_CHAT, "rimuru", ["space-1"]);
  await f.giveSpaces(OTHER, "furina", ["space-1"]);
  await expect(f.recall(CHAT)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");

  await f.follow.followAll();

  expect(await f.policyOf(CHAT)).toEqual(granted);
  expect(await f.policyOf(SECOND_CHAT)).toEqual(granted);
  expect(await f.policyOf(OTHER)).toBeNull();
  await expect(f.recall(CHAT)).resolves.toEqual([]);
});

test("a Bot keeps its memories when a Space is added or taken away", async () => {
  const f = await fixture();
  await f.giveSpaces(CHAT, "rimuru", ["space-1"]);
  await f.follow.follow(CHAT);
  await f.remember(CHAT);
  expect(await f.recall(CHAT)).toEqual(["The colour is teal"]);

  for (const spaces of [["space-1", "space-2"], ["space-2"]]) {
    await f.giveSpaces(CHAT, "rimuru", spaces);
    await expect(f.recall(CHAT)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await f.follow.follow(CHAT);
    expect(await f.recall(CHAT)).toEqual(["The colour is teal"]);
  }
});

test("no Space, no access: losing the last one ends it and nothing brings it back", async () => {
  const f = await fixture();
  await f.giveSpaces(CHAT, "rimuru", ["space-1"]);
  await f.follow.followAll();
  await f.giveSpaces(CHAT, "rimuru", []);
  await f.follow.followAll();
  await expect(f.recall(CHAT)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
});

test("moving one switch changes that switch in existing chats, on and off", async () => {
  const f = await fixture();
  await f.giveSpaces(CHAT, "rimuru", ["space-1"]);
  await f.follow.followAll();
  await f.ownerSaves(documentOf(bot("rimuru", { ...ON, memory: false }), bot("furina")));
  expect(await f.policyOf(CHAT)).toEqual({ ...granted, memory: false });
  await f.ownerSaves(documentOf(bot("rimuru", ON), bot("furina")));
  expect(await f.policyOf(CHAT)).toEqual(granted);
});

test("a choice made for one chat stands while the Bot's switch does not move", async () => {
  const f = await fixture();
  await f.giveSpaces(CHAT, "rimuru", ["space-1"]);
  await f.giveSpaces(OTHER, "furina", ["space-1"]);
  await f.setPolicy(CHAT, { ...granted, memory: false, skillDelivery: true });
  await f.setPolicy(OTHER, { ...nothing, memory: true });
  await f.follow.followAll();
  await f.ownerSaves(documentOf(bot("rimuru", { ...ON, research: false }), bot("furina")));
  expect(await f.policyOf(CHAT)).toEqual({
    research: false,
    memory: false,
    learning: true,
    skillDelivery: true,
  });
  expect(await f.policyOf(OTHER)).toEqual({ ...nothing, memory: true });
});

test("after a Space change a chat's own extra permission needs the Owner again", async () => {
  const f = await fixture();
  await f.giveSpaces(OTHER, "furina", ["space-1"]);
  await f.setPolicy(OTHER, { ...nothing, memory: true, skillDelivery: true });
  await f.giveSpaces(OTHER, "furina", ["space-1", "space-2"]);
  await f.follow.follow(OTHER);
  expect(await f.policyOf(OTHER)).toEqual(nothing);
});

test("the Bots defaults limit every Bot, and unknown defaults add nothing", async () => {
  const f = await fixture({ defaults: null });
  await f.giveSpaces(CHAT, "rimuru", ["space-1"]);
  await f.follow.followAll();
  expect(await f.policyOf(CHAT)).toBeNull();

  await f.setDefaults({ ...OFF, memory: true });
  expect(await f.policyOf(CHAT)).toEqual({ ...nothing, memory: true });
  await f.setDefaults(ON);
  expect(await f.policyOf(CHAT)).toEqual(granted);
  await f.setDefaults(OFF);
  expect(await f.policyOf(CHAT)).toEqual(nothing);
});

test("a repeat changes nothing, so no research in progress is stopped", async () => {
  const f = await fixture();
  await f.giveSpaces(CHAT, "rimuru", ["space-1"]);
  await f.follow.followAll();
  await f.follow.followAll();
  await f.follow.follow(CHAT);
  expect(await f.bindingRevision(CHAT)).toBe(1);
});

test("a chat with its own reviewed grant, an archived chat and a stopped host are left alone", async () => {
  const f = await fixture();
  await f.giveSpaces(CHAT, "rimuru", ["space-1"]);
  await f.giveSpaces(SECOND_CHAT, "rimuru", ["space-1"]);
  f.ownGrants.add(CHAT);
  f.archived.add(SECOND_CHAT);
  await f.follow.followAll();
  expect(await f.policyOf(CHAT)).toBeNull();
  expect(f.diagnose).toHaveBeenCalledWith("BOT_KNOWLEDGE_FOLLOW_FAILED", {
    agentId: SECOND_CHAT,
    error: "BOT_KNOWLEDGE_DENIED",
  });
  f.ownGrants.clear();
  f.archived.clear();
  f.follow.dispose();
  await f.follow.followAll();
  expect(await f.policyOf(CHAT)).toBeNull();
});
