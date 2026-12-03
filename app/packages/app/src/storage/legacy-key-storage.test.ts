import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

import { legacyStorageKey, withLegacyKeyFallback } from "./legacy-key-storage";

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
