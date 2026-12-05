// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { createOrchestrateModeStore, normalizeOrchestrateMode } from "./mode-store";

function memoryStorage(seed: Record<string, string> = {}): StateStorage & {
  snapshot(): Record<string, string>;
} {
  const values: Record<string, string> = { ...seed };
  return {
    getItem: vi.fn(async (name: string) => values[name] ?? null),
    setItem: vi.fn(async (name: string, value: string) => {
      values[name] = value;
    }),
    removeItem: vi.fn(async (name: string) => {
      delete values[name];
    }),
    snapshot: () => ({ ...values }),
  };
}

const NAME = "amble-orchestrate-mode-v1";

async function hydrated(storage: StateStorage) {
  const store = createOrchestrateModeStore(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  return store;
}

describe("normalizeOrchestrateMode", () => {
  it("keeps the three known modes and falls back to On this computer", () => {
    expect(normalizeOrchestrateMode("local")).toBe("local");
    expect(normalizeOrchestrateMode("cross-host")).toBe("cross-host");
    expect(normalizeOrchestrateMode("remote-agent")).toBe("remote-agent");
    expect(normalizeOrchestrateMode("broadcast")).toBe("local");
    expect(normalizeOrchestrateMode(null)).toBe("local");
    expect(normalizeOrchestrateMode(7)).toBe("local");
  });
});

describe("orchestrate mode store", () => {
  it("starts on On this computer and writes only the mode id", async () => {
    const storage = memoryStorage();
    const store = await hydrated(storage);
    expect(store.getState().lastMode).toBe("local");
    store.getState().setLastMode("remote-agent");
    await vi.waitFor(() =>
      expect(JSON.parse(storage.snapshot()[NAME] ?? "{}").state).toEqual({
        lastMode: "remote-agent",
      }),
    );
    expect(Object.keys(JSON.parse(storage.snapshot()[NAME]).state)).toEqual(["lastMode"]);
  });

  it("restores the remembered mode on the next open", async () => {
    const first = await hydrated(memoryStorage());
    first.getState().setLastMode("cross-host");
    await vi.waitFor(() => expect(first.getState().lastMode).toBe("cross-host"));

    const storage = memoryStorage({
      [NAME]: JSON.stringify({ state: { lastMode: "cross-host" } }),
    });
    const second = await hydrated(storage);
    expect(second.getState().lastMode).toBe("cross-host");
  });

  it("normalizes a stale or unparseable stored value instead of refusing to open", async () => {
    const stale = await hydrated(
      memoryStorage({ [NAME]: JSON.stringify({ state: { lastMode: "old-mode" } }) }),
    );
    expect(stale.getState().lastMode).toBe("local");

    const corrupt = await hydrated(memoryStorage({ [NAME]: "{not json" }));
    expect(corrupt.getState().lastMode).toBe("local");
  });

  it("keeps a mode chosen before storage finished loading", async () => {
    const store = createOrchestrateModeStore(
      memoryStorage({ [NAME]: JSON.stringify({ state: { lastMode: "cross-host" } }) }),
    );
    // A choice made in the same tick as the first read is the newer intent.
    store.getState().setLastMode("remote-agent");
    await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
    expect(store.getState().lastMode).toBe("remote-agent");
  });

  it("reports hydration only after the stored value has been read", async () => {
    const store = createOrchestrateModeStore(
      memoryStorage({ [NAME]: JSON.stringify({ state: { lastMode: "remote-agent" } }) }),
    );
    expect(store.getState().hydrated).toBe(false);
    await vi.waitFor(() => expect(store.getState().hydrated).toBe(true));
    expect(store.getState().lastMode).toBe("remote-agent");
  });

  it("never persists the in-session flags", async () => {
    const storage = memoryStorage();
    const store = await hydrated(storage);
    store.getState().setLastMode("cross-host");
    await vi.waitFor(() => expect(storage.snapshot()[NAME]).toBeDefined());
    expect(Object.keys(JSON.parse(storage.snapshot()[NAME]).state)).toEqual(["lastMode"]);
  });
});
