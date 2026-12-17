import { expect, test, vi } from "vitest";
import { createNotificationPreferences } from "./preferences";
import { shouldDeliverNotification } from "@getpaseo/protocol/agent-attention-notification";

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

test.each(["mine", "all", "off"] as const)(
  "%s persists on this device across restart",
  async (mode) => {
    const storage = memory();
    const phone = createNotificationPreferences(storage);
    const desktop = createNotificationPreferences(memory());
    await vi.waitFor(() =>
      expect(phone.persist.hasHydrated() && desktop.persist.hasHydrated()).toBe(true),
    );
    phone.getState().setMode(mode);
    const restarted = createNotificationPreferences(storage);
    await vi.waitFor(() => expect(restarted.persist.hasHydrated()).toBe(true));
    expect(restarted.getState().mode).toBe(mode);
    expect(desktop.getState().mode).toBe("all");
  },
);

test("invalid saved preferences retain existing All activity behavior", async () => {
  const storage = memory();
  storage.data.set(
    "amble-notifications-v1",
    JSON.stringify({ state: { mode: "invalid" }, version: 0 }),
  );
  const store = createNotificationPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().mode).toBe("all");
  expect(storage.data.size).toBe(0);
});

test.each([
  ["mine", true, true],
  ["mine", false, false],
  ["all", true, true],
  ["all", false, true],
  ["off", true, false],
  ["off", false, false],
] as const)("%s with own prompt %s delivers %s", (mode, own, delivered) => {
  expect(shouldDeliverNotification(mode, own)).toBe(delivered);
});

test("workspace snoozes survive restart and stay isolated by host, workspace and device", async () => {
  const storage = memory();
  const store = createNotificationPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  store.getState().muteWorkspace("host-a", "workspace", 123456);
  store.getState().muteWorkspace("host-b", "workspace", null);
  store.getState().muteWorkspace("host-a", "other", null);
  store.getState().setMode("mine");
  const restarted = createNotificationPreferences(storage);
  const otherDevice = createNotificationPreferences(memory());
  await vi.waitFor(() =>
    expect(restarted.persist.hasHydrated() && otherDevice.persist.hasHydrated()).toBe(true),
  );
  expect(restarted.getState().workspaceMutes).toEqual({
    "host-a": { workspace: 123456, other: null },
    "host-b": { workspace: null },
  });
  expect(otherDevice.getState().workspaceMutes).toEqual({});
  restarted.getState().resumeWorkspace("host-a", "workspace");
  expect(restarted.getState().workspaceMutes).toEqual({
    "host-a": { other: null },
    "host-b": { workspace: null },
  });
  expect(restarted.getState().mode).toBe("mine");
});

test("agent snoozes survive restart and stay isolated by host, agent and device", async () => {
  const storage = memory();
  const store = createNotificationPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  store.getState().muteAgent("host-a", "agent", 123456);
  store.getState().muteAgent("host-b", "agent", null);
  store.getState().muteAgent("host-a", "other", null);
  const restarted = createNotificationPreferences(storage);
  const otherDevice = createNotificationPreferences(memory());
  await vi.waitFor(() =>
    expect(restarted.persist.hasHydrated() && otherDevice.persist.hasHydrated()).toBe(true),
  );
  expect(restarted.getState().agentMutes).toEqual({
    "host-a": { agent: 123456, other: null },
    "host-b": { agent: null },
  });
  expect(otherDevice.getState().agentMutes).toEqual({});
  restarted.getState().resumeAgent("host-a", "agent");
  expect(restarted.getState().agentMutes).toEqual({
    "host-a": { other: null },
    "host-b": { agent: null },
  });
});

test("legacy device mode is retained when workspace settings have never been saved", async () => {
  const storage = memory();
  storage.data.set(
    "amble-notifications-v1",
    JSON.stringify({ state: { mode: "off" }, version: 0 }),
  );
  const store = createNotificationPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().mode).toBe("off");
  expect(store.getState().workspaceMutes).toEqual({});
});

test("routine completion summaries stay off until this device opts in", async () => {
  const storage = memory();
  storage.data.set(
    "amble-notifications-v1",
    JSON.stringify({ state: { mode: "all", workspaceMutes: {} }, version: 0 }),
  );
  const store = createNotificationPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().completionDigest).toEqual({ enabled: false, intervalMinutes: 15 });
});

test("the digest choice and cadence persist per device across restart", async () => {
  const storage = memory();
  const phone = createNotificationPreferences(storage);
  const desktop = createNotificationPreferences(memory());
  await vi.waitFor(() =>
    expect(phone.persist.hasHydrated() && desktop.persist.hasHydrated()).toBe(true),
  );
  phone.getState().setCompletionDigestEnabled(true);
  phone.getState().setCompletionDigestIntervalMinutes(5);

  const restarted = createNotificationPreferences(storage);
  await vi.waitFor(() => expect(restarted.persist.hasHydrated()).toBe(true));
  expect(restarted.getState().completionDigest).toEqual({ enabled: true, intervalMinutes: 5 });
  expect(desktop.getState().completionDigest).toEqual({ enabled: false, intervalMinutes: 15 });

  restarted.getState().setCompletionDigestEnabled(false);
  expect(restarted.getState().completionDigest).toEqual({ enabled: false, intervalMinutes: 5 });
});

test("an unusable saved cadence falls back to the default instead of throwing", async () => {
  const storage = memory();
  const store = createNotificationPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(() => store.getState().setCompletionDigestIntervalMinutes(0)).toThrow();
  expect(store.getState().completionDigest.intervalMinutes).toBe(15);
});
