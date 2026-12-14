import { afterEach, describe, expect, it, vi } from "vitest";

import type { AttachmentMetadata } from "@/attachments/types";
import { holdMessage, releaseHeld } from "@/features/queueing/host-queue/hold";
import { collectGarbageCollectionReferencedIds } from "./index";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.set(key, value),
    removeItem: async (key: string) => void storage.delete(key),
    getAllKeys: async () => [...storage.keys()],
  },
}));

const target = { serverId: "queued-image-server", agentId: "agent-1" };

function imageMetadata(id: string): AttachmentMetadata {
  return {
    id,
    mimeType: "image/png",
    storageType: "web-indexeddb",
    storageKey: id,
    createdAt: 0,
    fileName: `${id}.png`,
    byteSize: 10,
  };
}

describe("attachment cleanup and queued messages", () => {
  afterEach(() => {
    releaseHeld(target, "queued-1");
  });

  it("keeps the image of a queued message, whose draft was already cleared", () => {
    holdMessage(target, {
      id: "queued-1",
      text: "look at this",
      attachments: [{ kind: "image" as const, metadata: imageMetadata("queued-image") }],
      taskMode: "agent",
    });

    expect(collectGarbageCollectionReferencedIds().has("queued-image")).toBe(true);
  });

  it("lets go of the image once the queued message is gone", () => {
    holdMessage(target, {
      id: "queued-1",
      text: "look at this",
      attachments: [{ kind: "image" as const, metadata: imageMetadata("queued-image") }],
      taskMode: "agent",
    });
    expect(collectGarbageCollectionReferencedIds().has("queued-image")).toBe(true);

    releaseHeld(target, "queued-1");

    expect(collectGarbageCollectionReferencedIds().has("queued-image")).toBe(false);
  });
});
