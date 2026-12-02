import { expect, test, vi } from "vitest";
import { createRemoteDesktopConsent } from "./consent";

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

test("remembered consent survives a restart and stays per host", async () => {
  const storage = memory();
  const first = createRemoteDesktopConsent(storage);
  await vi.waitFor(() => expect(first.persist.hasHydrated()).toBe(true));
  first.getState().accept("host-mac");
  first.getState().accept("host-mac");
  expect(first.getState().acceptedServerIds).toEqual(["host-mac"]);

  const restarted = createRemoteDesktopConsent(storage);
  await vi.waitFor(() => expect(restarted.persist.hasHydrated()).toBe(true));
  expect(restarted.getState().acceptedServerIds).toEqual(["host-mac"]);
});

test("an invalid saved document is discarded rather than trusted", async () => {
  const storage = memory();
  storage.data.set(
    "amble-remote-desktop-consent-v1",
    JSON.stringify({ state: { acceptedServerIds: [1] }, version: 0 }),
  );
  const store = createRemoteDesktopConsent(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().acceptedServerIds).toEqual([]);
  expect(storage.data.size).toBe(0);
});
