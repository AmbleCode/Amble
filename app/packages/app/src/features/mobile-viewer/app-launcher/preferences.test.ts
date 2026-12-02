import { expect, test, vi } from "vitest";
import { createLauncherPreferences, selectLauncherApps } from "./preferences";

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
const apps = [
  { projectViewKey: "host-a:app", workspaceId: "primary" },
  { projectViewKey: "host-b:app", workspaceId: "other-host" },
];

test("device choices survive restart without changing another client's launcher", async () => {
  const phoneStorage = memory();
  const phone = createLauncherPreferences(phoneStorage),
    desktop = createLauncherPreferences(memory());
  await vi.waitFor(() =>
    expect(phone.persist.hasHydrated() && desktop.persist.hasHydrated()).toBe(true),
  );
  expect(selectLauncherApps(apps, phone.getState().selection)).toEqual(apps);
  phone.getState().setIncluded(
    "host-b:app",
    false,
    apps.map((app) => app.projectViewKey),
  );
  expect(selectLauncherApps(apps, phone.getState().selection)).toEqual([apps[0]]);
  expect(selectLauncherApps(apps, desktop.getState().selection)).toEqual(apps);
  const restarted = createLauncherPreferences(phoneStorage);
  await vi.waitFor(() => expect(restarted.persist.hasHydrated()).toBe(true));
  expect(restarted.getState().selection).toEqual(["host-a:app"]);
  const changed = [
    { ...apps[0], workspaceId: "prepared-worktree" },
    { projectViewKey: "new-app", workspaceId: "new" },
  ];
  expect(selectLauncherApps(changed, restarted.getState().selection)).toEqual([changed[0]]);
  restarted.getState().showAll();
  expect(selectLauncherApps(changed, restarted.getState().selection)).toEqual(changed);
});

test("an empty custom launcher persists and temporary catalog loss does not erase choices", async () => {
  const storage = memory(),
    store = createLauncherPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  store.getState().choose(["offline-app"]);
  store.getState().setIncluded("online-app", true, ["online-app"]);
  expect(store.getState().selection).toEqual(["offline-app", "online-app"]);
  expect(selectLauncherApps(apps, store.getState().selection)).toEqual([]);
  store.getState().choose([]);
  const restarted = createLauncherPreferences(storage);
  await vi.waitFor(() => expect(restarted.persist.hasHydrated()).toBe(true));
  expect(restarted.getState().selection).toEqual([]);
  expect(selectLauncherApps(apps, restarted.getState().selection)).toEqual([]);
});

test("persisted keys cannot create apps outside the admitted catalog", async () => {
  expect(selectLauncherApps(apps, ["unapproved-project"])).toEqual([]);
  const storage = memory();
  storage.data.set(
    "amble-quick-launcher-v1",
    JSON.stringify({ state: { selection: "invalid" }, version: 0 }),
  );
  const store = createLauncherPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().selection).toBeNull();
  expect(storage.data.has("amble-quick-launcher-v1")).toBe(false);
});
