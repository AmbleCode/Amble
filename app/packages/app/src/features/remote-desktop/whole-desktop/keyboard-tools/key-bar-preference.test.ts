import { expect, test, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
import { createKeyBarPreference } from "./key-bar-preference";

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

test("turning the bar off is remembered per computer and turning it on forgets it", async () => {
  const storage = memory();
  const store = createKeyBarPreference(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().hiddenByHost).toEqual({});
  store.getState().setHidden("host-a", true);
  const reopened = createKeyBarPreference(storage);
  await vi.waitFor(() => expect(reopened.persist.hasHydrated()).toBe(true));
  expect(reopened.getState().hiddenByHost).toEqual({ "host-a": true });
  reopened.getState().setHidden("host-b", true);
  reopened.getState().setHidden("host-a", false);
  expect(reopened.getState().hiddenByHost).toEqual({ "host-b": true });
});

test("a corrupt saved choice leaves the default of showing the bar", async () => {
  const storage = memory();
  storage.data.set(
    "amble-desktop-key-bar-v1",
    JSON.stringify({ version: 0, state: { hiddenByHost: { host: "no" } } }),
  );
  const store = createKeyBarPreference(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().hiddenByHost).toEqual({});
});
