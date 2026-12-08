import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.set(key, value),
    removeItem: async (key: string) => void storage.delete(key),
    getAllKeys: async () => [...storage.keys()],
  },
}));

import { collectSourcedAttachmentIds } from "@/attachments/gc-retention";
import { holdMessage, readHeld, releaseHeld, restoreHeld, useHeldMessages } from "./hold";
import { loadHeldRecords, removedElsewhere } from "./persist";

const target = { serverId: "host", agentId: "agent" };
const image = {
  kind: "image" as const,
  metadata: {
    id: "picture",
    mimeType: "image/png",
    storageType: "native-file" as const,
    storageKey: "picture",
    createdAt: 1,
  },
};
const message = (id: string) => ({
  id,
  text: id,
  attachments: [image],
  taskMode: "agent" as const,
});

/** What closing and reopening the app leaves: storage, and nothing in memory. */
const restart = () => useHeldMessages.setState({ held: {} });

describe("held messages on storage", () => {
  beforeEach(() => storage.clear());
  afterEach(async () => {
    for (const held of readHeld(target)) releaseHeld(target, held.id);
    await loadHeldRecords();
    restart();
  });

  it("brings messages back in order after a restart", async () => {
    holdMessage(target, message("first"));
    holdMessage(target, message("third"));
    holdMessage(target, message("second"), 1);
    await loadHeldRecords();
    restart();
    await restoreHeld();
    expect(readHeld(target).map((held) => held.id)).toEqual(["first", "second", "third"]);
  });

  it("protects their files before they are restored", async () => {
    holdMessage(target, message("first"));
    await loadHeldRecords();
    restart();
    expect(await collectSourcedAttachmentIds()).toContain("picture");
  });

  it("forgets a message once it leaves the device", async () => {
    holdMessage(target, message("first"));
    releaseHeld(target, "first");
    expect(await loadHeldRecords()).toEqual([]);
  });

  it("notices a message another window already handled", async () => {
    holdMessage(target, message("first"));
    await loadHeldRecords();
    expect(await removedElsewhere("first")).toBe(false);
    storage.clear();
    expect(await removedElsewhere("first")).toBe(true);
    expect(await removedElsewhere("never-stored")).toBe(false);
  });
});
