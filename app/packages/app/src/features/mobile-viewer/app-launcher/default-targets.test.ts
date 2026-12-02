import { expect, test, vi } from "vitest";
import { createAppTargetPreferences } from "./default-targets";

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

test("App default remains per host after restart and does not alter another client", async () => {
  const storage = memory();
  const phone = createAppTargetPreferences(storage);
  const desktop = createAppTargetPreferences(memory());
  await vi.waitFor(() =>
    expect(phone.persist.hasHydrated() && desktop.persist.hasHydrated()).toBe(true),
  );
  phone.getState().select("mac", { kind: "host-app", sourceId: "unity-game" });
  phone.getState().select("windows", { kind: "desktop", screenId: "screen-1" });
  expect(desktop.getState().byHost).toEqual({});
  const restarted = createAppTargetPreferences(storage);
  await vi.waitFor(() => expect(restarted.persist.hasHydrated()).toBe(true));
  expect(restarted.getState().byHost).toEqual({
    mac: { kind: "host-app", sourceId: "unity-game" },
    windows: { kind: "desktop", screenId: "screen-1" },
  });
  restarted.getState().clear("mac");
  expect(restarted.getState().byHost.windows).toEqual({ kind: "desktop", screenId: "screen-1" });
});

test("Native preview is a per-host App destination that survives restart", async () => {
  const storage = memory();
  const phone = createAppTargetPreferences(storage);
  await vi.waitFor(() => expect(phone.persist.hasHydrated()).toBe(true));
  phone.getState().select("mac", { kind: "native-preview" });
  const restarted = createAppTargetPreferences(storage);
  await vi.waitFor(() => expect(restarted.persist.hasHydrated()).toBe(true));
  expect(restarted.getState().byHost).toEqual({ mac: { kind: "native-preview" } });
});

test("malformed persisted targets fail closed and cannot add capture fields", async () => {
  const storage = memory();
  storage.data.set(
    "amble-app-default-targets-v1",
    JSON.stringify({
      state: {
        byHost: { mac: { kind: "desktop", screenId: "screen-1", grant: "desktop-control" } },
      },
      version: 0,
    }),
  );
  const store = createAppTargetPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().byHost).toEqual({});
  expect(() =>
    store
      .getState()
      .select("mac", { kind: "host-app", sourceId: "valid", grant: "control" } as never),
  ).toThrow();
});
