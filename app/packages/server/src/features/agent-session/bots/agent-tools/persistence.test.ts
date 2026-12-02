import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { FileBotsAgentSetupPersistence } from "./persistence.js";
import type { BotsAgentSetupReceipt } from "./setup.js";

const key = "a".repeat(64);
const receipt: BotsAgentSetupReceipt = {
  version: 1,
  key,
  digest: "b".repeat(64),
  callerAgentId: "parent",
  state: "created",
  agentId: "child",
  workspaceId: "workspace",
  descriptor: {
    version: 1,
    dotId: "song",
    name: "Researcher",
    instructions: "Research",
    createdAt: 1,
  },
};

test("exact private setup receipts survive service recreation; invalid keys, corrupt and oversized files deny", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-song-setup-"));
  try {
    const store = new FileBotsAgentSetupPersistence(directory);
    expect(await store.load(key)).toBeNull();
    await store.save(key, receipt);
    expect(await new FileBotsAgentSetupPersistence(directory).load(key)).toEqual(receipt);
    await expect(store.load("../escape")).rejects.toThrow("SONG_AGENT_SETUP_INVALID");
    await writeFile(path.join(directory, `${key}.json`), "{corrupt");
    await expect(store.load(key)).rejects.toThrow("SONG_AGENT_SETUP_UNAVAILABLE");
    await expect(store.save(key, receipt)).rejects.toThrow("SONG_AGENT_SETUP_UNAVAILABLE");
    await writeFile(path.join(directory, `${key}.json`), " ".repeat(128 * 1024 + 1));
    await expect(store.load(key)).rejects.toThrow("SONG_AGENT_SETUP_UNAVAILABLE");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a linked receipt directory cannot import or replace another location's data", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-song-linked-"));
  try {
    const real = path.join(root, "real");
    const linked = path.join(root, "linked");
    await mkdir(real);
    await symlink(real, linked, process.platform === "win32" ? "junction" : "dir");
    const store = new FileBotsAgentSetupPersistence(linked);
    await expect(store.save(key, receipt)).rejects.toThrow("SONG_AGENT_SETUP_UNAVAILABLE");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
