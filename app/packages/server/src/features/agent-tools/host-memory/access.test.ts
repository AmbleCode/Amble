import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  isOwnersBotChat,
  resolveChatMemory,
  type MemoryAccessPorts,
  type MemoryChatFacts,
} from "./access.js";
import { HostMemory } from "./store.js";

let directory: string;
let memory: HostMemory;
let chats: Record<string, MemoryChatFacts>;
const shared = new Set<string>();

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "amble-memory-access-"));
  memory = new HostMemory(directory);
  shared.clear();
  chats = {
    mine: {},
    phone: { owner: { kind: "device", principalId: "my-phone" } },
    appOnly: { owner: { kind: "device", principalId: "app-only" } },
    slack: { owner: { kind: "device", principalId: "slack:someone" } },
    delegated: { owner: { kind: "daemon" } as MemoryChatFacts["owner"] },
    helper: { internal: true },
    bot: { labels: { bot: "scout" } },
    otherBot: { labels: { bot: "writer" } },
  };
});
afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

const child = (parent: string): MemoryChatFacts => ({
  labels: { [PARENT_AGENT_ID_LABEL]: parent },
});

function ports(): MemoryAccessPorts {
  return {
    memory,
    facts: async (id) => chats[id] ?? null,
    isShared: (id) => shared.has(id),
    botOf: async (_id, facts) => facts.labels?.bot ?? null,
    isBotHelper: async () => false,
    isOwnerDevice: (id) => {
      if (id === "slack:someone") throw new Error("not paired");
      return id === "my-phone";
    },
  };
}
const of = (id: string) => resolveChatMemory(ports(), id);

test("gives the owner's memory to their own chats and full-access devices", async () => {
  expect(await of("mine")).toBe(memory);
  expect(await of("phone")).toBe(memory);
});

test("keeps it from everyone else", async () => {
  for (const id of ["appOnly", "slack", "delegated", "helper", "unknown"])
    expect(await of(id), id).toBeNull();
});

test("gives each Bot only its own", async () => {
  const scout = await of("bot");
  const writer = await of("otherBot");
  expect(scout).not.toBe(memory);
  expect(writer).not.toBe(memory);
  expect(scout).not.toBe(writer);
  await scout!.agentWrite("memory", [{ action: "add", content: "Scout only." }]);
  expect(JSON.stringify((await writer!.state()).stores)).not.toContain("Scout only.");
  expect(JSON.stringify((await memory.state()).stores)).not.toContain("Scout only.");
});

test("a helper inherits the restrictions of every chat above it", async () => {
  chats.ok = child("mine");
  chats.ofSlack = child("slack");
  chats.grandchild = child("ofSlack");
  chats.ofBot = child("bot");
  chats.orphan = child("gone");
  expect(await of("ok")).toBe(memory);
  for (const id of ["ofSlack", "grandchild", "ofBot", "orphan"])
    expect(await of(id), id).toBeNull();
});

test("a chat that was ever shared stays without memory, as do its helpers", async () => {
  chats.ofMine = child("mine");
  shared.add("mine");
  expect(await of("mine")).toBeNull();
  expect(await of("ofMine")).toBeNull();
  await memory.markShared("mine");
  shared.clear();
  expect(await of("mine")).toBeNull();
  expect(await of("ofMine")).toBeNull();
});

test("shares the owner's facts with their own Bot chats only", async () => {
  const gets = (id: string) => isOwnersBotChat(ports(), id);
  expect(await gets("bot")).toBe(true);
  chats.appBot = { ...chats.bot, owner: chats.phone.owner };
  expect(await gets("appBot")).toBe(true);
  chats.slackBot = { ...chats.bot, owner: chats.slack.owner };
  chats.delegatedBot = { ...chats.bot, owner: chats.delegated.owner };
  chats.helperBot = { ...chats.bot, internal: true };
  for (const id of ["mine", "slackBot", "delegatedBot", "helperBot", "unknown"])
    expect(await gets(id), id).toBe(false);
  shared.add("bot");
  expect(await gets("bot")).toBe(false);
});
