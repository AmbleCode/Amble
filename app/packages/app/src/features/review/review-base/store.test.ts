import { describe, expect, it, vi } from "vitest";
import { createReviewBaseStore } from "./store";

function storage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: vi.fn(async (key: string) => values.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      values.delete(key);
    }),
  };
}
describe("device-local comparison base persistence", () => {
  it("does no import-time storage read and remembers distinct scoped choices and reset", async () => {
    const disk = storage();
    disk.values.set("workspace-layout-state", "keep panes and drafts");
    const first = createReviewBaseStore(disk);
    expect(disk.getItem).not.toHaveBeenCalled();
    await first.getState().hydrate();
    first.getState().select("host/repo/work-a", "refs/heads/main");
    first.getState().select("host/repo/work-b", "refs/remotes/upstream/main");
    await vi.waitFor(() => expect(disk.setItem).toHaveBeenCalledTimes(2));
    const restored = createReviewBaseStore(disk);
    await restored.getState().hydrate();
    expect(restored.getState().selectedByScope).toEqual({
      "host/repo/work-a": "refs/heads/main",
      "host/repo/work-b": "refs/remotes/upstream/main",
    });
    restored.getState().select("host/repo/work-a", null);
    await vi.waitFor(() => expect(disk.setItem).toHaveBeenCalledTimes(3));
    const reset = createReviewBaseStore(disk);
    await reset.getState().hydrate();
    expect(reset.getState().selectedByScope["host/repo/work-a"]).toBeNull();
    expect(reset.getState().selectedByScope["host/repo/work-b"]).toBe("refs/remotes/upstream/main");
    expect(disk.values.get("workspace-layout-state")).toBe("keep panes and drafts");
  });
  it("never lets old hydration replace an explicit selection or reset", async () => {
    const disk = storage();
    let release!: (value: string) => void;
    disk.getItem.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );
    const store = createReviewBaseStore(disk);
    const loaded = store.getState().hydrate();
    store.getState().select("changed", "refs/heads/new");
    store.getState().select("reset", null);
    release(
      JSON.stringify({
        selectedByScope: {
          changed: "refs/heads/old",
          reset: "refs/heads/old",
          kept: "refs/heads/kept",
        },
      }),
    );
    await loaded;
    expect(store.getState().selectedByScope).toEqual({
      changed: "refs/heads/new",
      reset: null,
      kept: "refs/heads/kept",
    });
  });
  it("retains the current choice and reports failed persistence without rejecting future writes", async () => {
    const disk = storage();
    const store = createReviewBaseStore(disk);
    await store.getState().hydrate();
    disk.setItem.mockRejectedValueOnce(new Error("disk unavailable"));
    store.getState().select("scope", "refs/heads/main");
    await vi.waitFor(() => expect(store.getState().storageError).toBe(true));
    expect(store.getState().selectedByScope.scope).toBe("refs/heads/main");
    store.getState().select("scope", "refs/heads/next");
    await vi.waitFor(() => expect(store.getState().storageError).toBe(false));
    expect(store.getState().selectedByScope.scope).toBe("refs/heads/next");
  });
  it("rejects malformed saved data and command/revision input without writing it", async () => {
    const disk = storage();
    disk.getItem.mockResolvedValueOnce(JSON.stringify({ selectedByScope: { scope: "--help" } }));
    const store = createReviewBaseStore(disk);
    await store.getState().hydrate();
    expect(store.getState().storageError).toBe(true);
    store.getState().select("scope", "refs/heads/main~1");
    expect(store.getState().selectedByScope).toEqual({});
    expect(disk.setItem).not.toHaveBeenCalled();
  });
  it.each(["retry", "next-selection"])(
    "preserves other saved scopes after failed reads and recovery through %s",
    async (recovery) => {
      const disk = storage();
      const key = "review-comparison-bases-v1";
      const previous = JSON.stringify({
        selectedByScope: {
          changed: "refs/heads/old",
          other: "refs/remotes/upstream/main",
        },
      });
      disk.values.set(key, previous);
      disk.getItem.mockRejectedValue(new Error("read temporarily unavailable"));
      const store = createReviewBaseStore(disk);
      await store.getState().hydrate();
      store.getState().select("changed", "refs/heads/new");
      await store.getState().hydrate();
      expect(store.getState().selectedByScope.changed).toBe("refs/heads/new");
      expect(store.getState().storageError).toBe(true);
      expect(disk.setItem).not.toHaveBeenCalled();
      expect(disk.removeItem).not.toHaveBeenCalled();
      expect(disk.values.get(key)).toBe(previous);

      disk.getItem.mockImplementation(async (name) => disk.values.get(name) ?? null);
      if (recovery === "retry") await store.getState().hydrate();
      else {
        store.getState().select("new-scope", "refs/heads/third");
        await vi.waitFor(() => expect(disk.setItem).toHaveBeenCalledTimes(1));
      }
      expect(store.getState().storageError).toBe(false);
      expect(JSON.parse(disk.values.get(key)!).selectedByScope).toEqual({
        changed: "refs/heads/new",
        other: "refs/remotes/upstream/main",
        ...(recovery === "next-selection" ? { "new-scope": "refs/heads/third" } : {}),
      });
    },
  );
  it("retains an explicit reset during failed hydration without erasing other scopes on retry", async () => {
    const disk = storage();
    const key = "review-comparison-bases-v1";
    const previous = JSON.stringify({
      selectedByScope: {
        reset: "refs/heads/old",
        other: "refs/heads/kept",
      },
    });
    disk.values.set(key, previous);
    disk.getItem.mockRejectedValue(new Error("read unavailable"));
    const store = createReviewBaseStore(disk);
    await store.getState().hydrate();
    store.getState().select("reset", null);
    await store.getState().hydrate();
    expect(store.getState().selectedByScope.reset).toBeNull();
    expect(store.getState().storageError).toBe(true);
    expect(disk.setItem).not.toHaveBeenCalled();
    expect(disk.values.get(key)).toBe(previous);

    disk.getItem.mockImplementation(async (name) => disk.values.get(name) ?? null);
    await store.getState().hydrate();
    expect(JSON.parse(disk.values.get(key)!).selectedByScope).toEqual({
      reset: null,
      other: "refs/heads/kept",
    });
    expect(store.getState().storageError).toBe(false);
  });
  it.each(["not JSON", JSON.stringify({ selectedByScope: { other: "--help" } })])(
    "does not silently overwrite invalid saved bytes even after a valid selection",
    async (previous) => {
      const disk = storage();
      const key = "review-comparison-bases-v1";
      disk.values.set(key, previous);
      const store = createReviewBaseStore(disk);
      await store.getState().hydrate();
      store.getState().select("changed", "refs/heads/new");
      await store.getState().hydrate();
      expect(store.getState().selectedByScope.changed).toBe("refs/heads/new");
      expect(store.getState().storageError).toBe(true);
      expect(disk.setItem).not.toHaveBeenCalled();
      expect(disk.removeItem).not.toHaveBeenCalled();
      expect(disk.values.get(key)).toBe(previous);

      disk.values.set(key, JSON.stringify({ selectedByScope: { other: "refs/heads/recovered" } }));
      await store.getState().hydrate();
      expect(JSON.parse(disk.values.get(key)!).selectedByScope).toEqual({
        other: "refs/heads/recovered",
        changed: "refs/heads/new",
      });
    },
  );
});
