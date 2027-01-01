import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

import { renamedWebStorage } from "./legacy-key-fallback";
import { legacyStorageKey, previousStorageKeys, withLegacyKeyFallback } from "./legacy-key-storage";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
}

// Fixtures are the keys v0.1.11 wrote (`lyre-*`); v0.2.0 wrote the `amble-*` spelling.
describe("pre-rename storage keys", () => {
  it("maps current keys to the spelling v0.1.11 wrote, including id-suffixed families", () => {
    expect(legacyStorageKey("amble-third-party-ai-consent-v1")).toBe(
      "lyre-third-party-ai-consent-v1",
    );
    expect(legacyStorageKey("amble-song-draft-policy-v1:draft%201")).toBe(
      "lyre-song-draft-policy-v1:draft%201",
    );
    expect(legacyStorageKey("amble-music-host-sync-v1:srv_1")).toBe(
      "lyre-music-host-sync-v1:srv_1",
    );
    expect(legacyStorageKey("amble-bot-pets-synced-v1:srv_1")).toBeNull();
    expect(legacyStorageKey("lyre-notifications-v1")).toBeNull();
  });

  it("reads data an earlier install wrote under the old key", async () => {
    const storage = withLegacyKeyFallback(memory({ "lyre-notifications-v1": '{"state":1}' }));
    expect(await storage.getItem("amble-notifications-v1")).toBe('{"state":1}');
  });

  it("prefers the current key over the old one", async () => {
    const storage = withLegacyKeyFallback(
      memory({ "lyre-notifications-v1": "old", "amble-notifications-v1": "new" }),
    );
    expect(await storage.getItem("amble-notifications-v1")).toBe("new");
  });

  it("writes the current key, leaves the old value in place and never invents data", async () => {
    const base = memory({ "lyre-host-wake-v1": "old" });
    const storage = withLegacyKeyFallback(base);
    await storage.setItem("amble-host-wake-v1", "next");
    expect(base.data.get("amble-host-wake-v1")).toBe("next");
    expect(base.data.get("lyre-host-wake-v1")).toBe("old");
    expect(await storage.getItem("amble-unrelated-v1")).toBeNull();
  });

  it("a removal clears both spellings so the old value cannot come back", async () => {
    const base = memory({ "lyre-error-history-v1": "old", "amble-error-history-v1": "new" });
    const storage = withLegacyKeyFallback(base);
    await storage.removeItem("amble-error-history-v1");
    expect(await storage.getItem("amble-error-history-v1")).toBeNull();
    expect(base.data.size).toBe(0);
  });
});

// Fixtures are the Bots keys 0.2.3 wrote (`amble-song-*`, and `amble-music-host-sync-v1`); 0.2.4
// writes `amble-bot-*`. Data found under an earlier spelling is copied once and never deleted.
describe("Bots device keys renamed in 0.2.4", () => {
  const draft = "amble-song-draft-policy-v1:draft%201";
  const next = "amble-bot-draft-policy-v1:draft%201";

  it("lists the earlier spellings of a renamed key, nearest release first", () => {
    expect(previousStorageKeys(next)).toEqual([draft, "lyre-song-draft-policy-v1:draft%201"]);
    expect(previousStorageKeys("amble-bot-host-sync-v1:srv_1")).toEqual([
      "amble-music-host-sync-v1:srv_1",
      "lyre-music-host-sync-v1:srv_1",
    ]);
    // A key that was first written after the earlier rename has no `lyre-` spelling.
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
    const storage = withLegacyKeyFallback(memory({ "lyre-song-runtime-v1": '{"on":true}' }));
    expect(await storage.getItem("amble-bot-runtime-v1")).toBe('{"on":true}');
  });

  it("a removal clears every spelling so an earlier value cannot come back", async () => {
    const base = memory({
      [draft]: "old",
      [next]: "new",
      "lyre-song-draft-policy-v1:draft%201": "older",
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

it("reads a dotted key saved under the former name, copies it, and removes both", async () => {
  const values = new Map([["lyre.account.example.test.refresh", "token"]]);
  const storage = renamedWebStorage({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  });
  expect(storage.getItem("amble.account.example.test.refresh")).toBe("token");
  expect([...values.keys()]).toEqual([
    "lyre.account.example.test.refresh",
    "amble.account.example.test.refresh",
  ]);
  storage.removeItem("amble.account.example.test.refresh");
  expect(storage.getItem("amble.account.example.test.refresh")).toBeNull();
});

it("maps only the dotted keys that were renamed", () => {
  expect(previousStorageKeys("amble.client.signing-identity.v1")).toEqual([
    "lyre.client.signing-identity.v1",
  ]);
  expect(previousStorageKeys('amble.file-draft.v1:["h"]')).toEqual(['lyre.file-draft.v1:["h"]']);
  expect(previousStorageKeys("amble.studio")).toEqual([]);
});
