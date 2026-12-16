import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { searchPastChats, type PastChatPorts } from "./search.js";
import { HostMemory } from "./store.js";

let directory: string;
let memory: HostMemory;
beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "amble-memory-search-"));
  memory = new HostMemory(directory);
});
afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

const read: string[] = [];
function ports(): PastChatPorts {
  const chat = (id: string, day: number) => ({ id, title: id, updatedAt: `2026-01-0${day}` });
  return {
    memoryFor: async (id) => {
      if (id === "guest") return null;
      return id.startsWith("bot") ? memory.forBot("scout") : memory;
    },
    chats: async () => [chat("now", 5), chat("old", 1), chat("bot-chat", 3), chat("guest", 4)],
    messages: async (id) => {
      read.push(id);
      return [{ seq: 1, role: "user", text: `The deploy key lives in the vault (${id}).` }];
    },
  };
}
const ids = (found: object) =>
  (found as { chats: { chat_id: string }[] }).chats.map((c) => c.chat_id);

test("is refused for ordinary chats by default, while Bots can still search their own chats", async () => {
  await expect(searchPastChats(ports(), "now", {})).rejects.toThrow("turned searching");
  expect(ids(await searchPastChats(ports(), "bot-other", {}))).toEqual(["bot-chat"]);
});

test("finds only chats that share the caller's memory when enabled", async () => {
  await memory.updateSettings({ sessionSearchEnabled: true });
  read.length = 0;
  expect(ids(await searchPastChats(ports(), "now", { query: "deploy vault" }))).toEqual(["old"]);
  expect(read).toEqual(["old"]);
  expect(ids(await searchPastChats(ports(), "bot-other", {}))).toEqual(["bot-chat"]);
  expect(ids(await searchPastChats(ports(), "now", { query: "absent" }))).toEqual([]);
});

test("reads a visible chat and answers the same for hidden and missing ones", async () => {
  await memory.updateSettings({ sessionSearchEnabled: true });
  const found = await searchPastChats(ports(), "now", { chat_id: "old" });
  expect(found).toMatchObject({ chat_id: "old", messages: [{ seq: 1 }] });
  for (const chat_id of ["guest", "bot-chat", "nothing"])
    await expect(searchPastChats(ports(), "now", { chat_id })).rejects.toThrow(
      "No such past chat.",
    );
});

test("is refused without memory, and when the owner turns it off", async () => {
  await expect(searchPastChats(ports(), "guest", {})).rejects.toThrow("not available");
  await expect(searchPastChats(ports(), "now", {})).rejects.toThrow("turned searching");
});
