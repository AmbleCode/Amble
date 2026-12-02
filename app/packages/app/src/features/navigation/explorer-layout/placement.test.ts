import { describe, expect, it } from "vitest";
import { createExplorerPlacementStore } from "./index";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
}

describe("Explorer placement", () => {
  it("remembers each computer/workspace choice across hydration without changing layout storage", async () => {
    const storage = memoryStorage();
    storage.values.set("workspace-layout-state", "existing layout and drafts");
    const store = createExplorerPlacementStore(storage);
    await store.persist.rehydrate();
    store.getState().setSide("host-a:workspace-a", "left");
    store.getState().setSide("host-b:workspace-a", "right");

    const restored = createExplorerPlacementStore(storage);
    await restored.persist.rehydrate();
    expect(restored.getState().sideByWorkspace).toEqual({
      "host-a:workspace-a": "left",
      "host-b:workspace-a": "right",
    });
    expect(restored.getState().sideByWorkspace["host-a:workspace-b"]).toBeUndefined();
    expect(storage.values.get("workspace-layout-state")).toBe("existing layout and drafts");
  });

  it("restores automatic placement for only the selected workspace", async () => {
    const storage = memoryStorage();
    const store = createExplorerPlacementStore(storage);
    await store.persist.rehydrate();
    store.getState().setSide("host:a", "left");
    store.getState().setSide("host:b", "right");
    store.getState().setSide("host:a", null);
    const restored = createExplorerPlacementStore(storage);
    await restored.persist.rehydrate();
    expect(restored.getState().sideByWorkspace).toEqual({ "host:b": "right" });
  });

  it("ignores an empty workspace and invalid persisted placement", async () => {
    const storage = memoryStorage();
    storage.values.set(
      "workspace-explorer-placement",
      JSON.stringify({
        state: { sideByWorkspace: { "host:a": "bottom" } },
        version: 0,
      }),
    );
    const store = createExplorerPlacementStore(storage);
    await store.persist.rehydrate();
    store.getState().setSide("  ", "left");
    expect(store.getState().sideByWorkspace).toEqual({});
  });
});
