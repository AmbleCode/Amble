import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

import { previousStorageKeys, withLegacyKeyFallback } from "./legacy-key-storage";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
}

// Fixtures are the Bots keys 0.2.3 wrote (`amble-song-*`, and `amble-music-host-sync-v1`); 0.2.4
// writes `amble-bot-*`. Data found under an earlier spelling is copied once and never deleted.
describe("Bots device keys renamed in 0.2.4", () => {
  const draft = "amble-song-draft-policy-v1:draft%201";
  const next = "amble-bot-draft-policy-v1:draft%201";

  it("lists the earlier spellings of a renamed key, nearest release first", () => {
    expect(previousStorageKeys(next)).toEqual([draft]);
    expect(previousStorageKeys("amble-bot-host-sync-v1:srv_1")).toEqual([
      "amble-music-host-sync-v1:srv_1",
    ]);
    // A key that was first written after the earlier rename has no `amble-` spelling.
    expect(previousStorageKeys("amble-bot-draft-ordinary-v1:d")).toEqual([
      "amble-song-draft-ordinary-v1:d",
    ]);
    expect(previousStorageKeys("amble-bot-pets-synced-v1:srv_1")).toEqual([]);
  });

  it("reads what 0.2.3 wrote, copies it to the new key and leaves the old key in place", async () => {
    const base = memory({ [draft]: '{"policy":1}' });
    const storage = withLegacyKeyFallback(base);
    expect(await storage.getItem(next)).toBe('{"policy":1}');
    expect(base.data.get(next)).toBe('{"policy":1}');
    expect(base.data.get(draft)).toBe('{"policy":1}');
  });

  it("is idempotent and never replaces a value already under the new key", async () => {
    const base = memory({ [draft]: "old", [next]: "newer" });
    const storage = withLegacyKeyFallback(base);
    expect(await storage.getItem(next)).toBe("newer");
    expect(await storage.getItem(next)).toBe("newer");
    expect(base.data.get(next)).toBe("newer");
    expect(base.data.get(draft)).toBe("old");
  });

  it("reads host sync state from its former key, which was not spelled like the others", async () => {
    const base = memory({ "amble-music-host-sync-v1:srv_1": '{"synced":true}' });
    const storage = withLegacyKeyFallback(base);
    expect(await storage.getItem("amble-bot-host-sync-v1:srv_1")).toBe('{"synced":true}');
  });

  it("still finds data an install from before the first rename wrote", async () => {
    const storage = withLegacyKeyFallback(memory({ "amble-song-runtime-v1": '{"on":true}' }));
    expect(await storage.getItem("amble-bot-runtime-v1")).toBe('{"on":true}');
  });

  it("a removal clears every spelling so an earlier value cannot come back", async () => {
    const base = memory({
      [draft]: "old",
      [next]: "new",
    });
    const storage = withLegacyKeyFallback(base);
    await storage.removeItem(next);
    expect(await storage.getItem(next)).toBeNull();
    expect(base.data.size).toBe(0);
  });

  it("never invents data for a key nobody wrote", async () => {
    const storage = withLegacyKeyFallback(memory());
    expect(await storage.getItem(next)).toBeNull();
  });
});
