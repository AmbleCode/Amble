import { describe, expect, test, vi } from "vitest";
import {
  createErrorHistoryStore,
  ERROR_HISTORY_STORAGE_KEY,
  filterErrorEntries,
  groupErrorEntriesByDevice,
  MAX_ERROR_ENTRIES_PER_DEVICE,
} from "./store";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: async (key: string) => {
      data.delete(key);
    },
  };
}

async function hydratedStore(storage: ReturnType<typeof memory>) {
  const store = createErrorHistoryStore(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  return store;
}

describe("error history store", () => {
  test("records a described entry with a resolution state", async () => {
    const store = await hydratedStore(memory());
    const entry = store.getState().record({
      code: "PREVIEW_START_FAILED",
      deviceKind: "host",
      deviceId: "host:a",
      deviceLabel: "Computer A",
    });
    expect(entry.code).toBe("PREVIEW_START_FAILED");
    expect(entry.resolutionState).toBe("open");
    expect(entry.severity).toBe("error");
    expect(store.getState().entries).toHaveLength(1);
  });

  test("bounds the ring buffer per device", async () => {
    const store = await hydratedStore(memory());
    for (let index = 0; index < MAX_ERROR_ENTRIES_PER_DEVICE + 5; index += 1) {
      store.getState().record({
        code: "PREVIEW_LAUNCH_FAILED",
        deviceKind: "host",
        deviceId: "host:a",
        deviceLabel: "Computer A",
        context: { index: String(index) },
      });
    }
    const entries = store.getState().entries;
    expect(entries).toHaveLength(MAX_ERROR_ENTRIES_PER_DEVICE);
    expect(entries[0]?.context.index).toBe("5");
  });

  test("keeps devices independent in the per-device ring", async () => {
    const store = await hydratedStore(memory());
    store.getState().record({
      code: "CLIENT_UNHANDLED_ERROR",
      deviceKind: "app",
      deviceId: "client:a",
      deviceLabel: "Phone",
    });
    store.getState().record({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      deviceId: "host:a",
      deviceLabel: "Computer A",
    });
    expect(groupErrorEntriesByDevice(store.getState().entries)).toHaveLength(2);
  });

  test("supersedes an earlier open entry for the same device, code and scope", async () => {
    const store = await hydratedStore(memory());
    const first = store.getState().record({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      deviceId: "host:a",
      deviceLabel: "Computer A",
      projectId: "p1",
      sessionId: "s1",
    });
    store.getState().record({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      deviceId: "host:a",
      deviceLabel: "Computer A",
      projectId: "p1",
      sessionId: "s1",
    });
    const updated = store.getState().entries.find((entry) => entry.id === first.id);
    expect(updated?.resolutionState).toBe("superseded");
  });

  test("applies explicit resolution transitions", async () => {
    const store = await hydratedStore(memory());
    const entry = store.getState().record({
      code: "CLIENT_UNHANDLED_ERROR",
      deviceKind: "app",
      deviceId: "client:a",
      deviceLabel: "Phone",
    });
    store.getState().setResolution(entry.id, "retrying");
    expect(store.getState().entries[0]?.resolutionState).toBe("retrying");
    store.getState().setResolution(entry.id, "resolved");
    expect(store.getState().entries[0]?.resolutionState).toBe("resolved");
  });

  test("round-trips persisted entries across a restart", async () => {
    const storage = memory();
    const first = await hydratedStore(storage);
    first.getState().record({
      code: "CLIENT_FATAL_ERROR",
      deviceKind: "app",
      deviceId: "client:a",
      deviceLabel: "Phone",
    });
    await vi.waitFor(() => expect(storage.data.has(ERROR_HISTORY_STORAGE_KEY)).toBe(true));

    const restarted = await hydratedStore(storage);
    expect(restarted.getState().entries).toHaveLength(1);
    expect(restarted.getState().entries[0]?.code).toBe("CLIENT_FATAL_ERROR");
  });

  test("clears invalid persisted data", async () => {
    const storage = memory();
    storage.data.set(
      ERROR_HISTORY_STORAGE_KEY,
      JSON.stringify({ state: { entries: [{ bogus: true }] }, version: 0 }),
    );
    const store = await hydratedStore(storage);
    expect(store.getState().entries).toEqual([]);
    expect(storage.data.size).toBe(0);
  });

  test("filters by device, code, date range and resolution", async () => {
    const store = await hydratedStore(memory());
    const older = store.getState().record({
      code: "CLIENT_UNHANDLED_ERROR",
      deviceKind: "app",
      deviceId: "client:a",
      deviceLabel: "Phone",
      at: "2026-01-01T00:00:00.000Z",
    });
    store.getState().setResolution(older.id, "resolved");
    store.getState().record({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      deviceId: "host:a",
      deviceLabel: "Computer A",
      at: "2026-06-01T00:00:00.000Z",
    });
    const entries = store.getState().entries;

    expect(filterErrorEntries(entries, { deviceId: "host:a" })).toHaveLength(1);
    expect(filterErrorEntries(entries, { code: "CLIENT_UNHANDLED_ERROR" })).toHaveLength(1);
    expect(filterErrorEntries(entries, { resolution: "resolved" })).toHaveLength(1);
    expect(filterErrorEntries(entries, { resolution: "all" })).toHaveLength(2);
    expect(filterErrorEntries(entries, { from: "2026-05-01T00:00:00.000Z" })).toHaveLength(1);
    expect(
      filterErrorEntries(entries, {
        from: "2025-01-01T00:00:00.000Z",
        to: "2026-02-01T00:00:00.000Z",
      }),
    ).toHaveLength(1);
  });

  test("clears a device and all history", async () => {
    const store = await hydratedStore(memory());
    store.getState().record({
      code: "CLIENT_UNHANDLED_ERROR",
      deviceKind: "app",
      deviceId: "client:a",
      deviceLabel: "Phone",
    });
    store.getState().record({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      deviceId: "host:a",
      deviceLabel: "Computer A",
    });
    store.getState().clearDevice("client:a");
    expect(store.getState().entries).toHaveLength(1);
    store.getState().clearAll();
    expect(store.getState().entries).toEqual([]);
  });
});
