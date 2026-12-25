import { expect, test, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
import { createDesktopQualityPreferences } from "./store";
import { DEFAULT_DESKTOP_VIEWING } from "./viewing-model";
import { DEFAULT_DESKTOP_QUALITY } from "./model";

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
test("host-scoped preferences survive restart and updates preserve explicit limits", async () => {
  const storage = memory();
  const store = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  store.getState().update("host-a", {
    frameRate: 120,
    bitrateKbps: 8000,
    resolution: { width: 1920, height: 1080 },
  });
  store.getState().update("host-a", { videoPreference: "motion" });
  store.getState().update("host-b", { frameRate: 30 });
  const reopened = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(reopened.persist.hasHydrated()).toBe(true));
  expect(reopened.getState().byHost["host-a"]).toEqual({
    videoPreference: "motion",
    frameRate: 120,
    bitrateKbps: 8000,
    resolution: { width: 1920, height: 1080 },
  });
  expect(reopened.getState().byHost["host-b"]?.videoPreference).toBe("detail");
  expect(storage.data.get("amble-desktop-quality-v1")).not.toMatch(
    /sessionId|transport|credential|token/,
  );
});
test("rejects stored live-session fields and invalid caps", async () => {
  const storage = memory();
  storage.data.set(
    "amble-desktop-quality-v1",
    JSON.stringify({ state: { byHost: {}, sessionId: "secret" }, version: 0 }),
  );
  const store = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().byHost).toEqual({});
  expect(storage.data.size).toBe(0);
  expect(() => store.getState().update("host", { frameRate: 999 })).toThrow();
});

test("failed device storage settles hydration with safe defaults", async () => {
  const store = createDesktopQualityPreferences({
    ...memory(),
    getItem: async () => {
      throw new Error("storage unavailable");
    },
  });
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().byHost).toEqual({});
});

test("all viewing choices survive a device restart and stay isolated by host", async () => {
  const storage = memory();
  const store = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  const preference = {
    fit: "cover" as const,
    zoom: 1.75,
    pointerMode: "trackpad" as const,
    trackpadSensitivity: "normal" as const,
    captureSystemShortcuts: true,
    swapMouseButtons: true,
    reverseScrolling: true,
    capturedMouse: true,
    sendPenTouch: true,
    preferModernCodecs: true,
    sendGamepad: false,
    showStats: true,
    showCompactStats: false,
    showKeyboardTools: true,
    showWarnings: false,
    showLocalCursor: true,
    muteWhenInactive: false,
    audioMuted: true,
    audioQuality: "highest" as const,
  };
  store.getState().updateViewing("host-a", preference);
  store.getState().update("host-a", { frameRate: 60 });
  store.getState().updateViewing("host-b", { zoom: 2 });
  const reopened = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(reopened.persist.hasHydrated()).toBe(true));
  expect(reopened.getState().viewingByHost["host-a"]).toEqual(preference);
  expect(reopened.getState().viewingByHost["host-b"]).toEqual({
    ...DEFAULT_DESKTOP_VIEWING,
    zoom: 2,
  });
  expect(reopened.getState().byHost["host-a"]?.frameRate).toBe(60);
  expect(storage.data.get("amble-desktop-quality-v1")).not.toMatch(
    /sessionId|transport|credential|token|control|consent/,
  );
  expect(() => store.getState().updateViewing("host-a", { zoom: 8 })).toThrow();
});

test("existing quality-only storage upgrades without losing saved video limits", async () => {
  const storage = memory();
  const quality = { ...DEFAULT_DESKTOP_QUALITY, frameRate: 120 };
  storage.data.set(
    "amble-desktop-quality-v1",
    JSON.stringify({ state: { byHost: { host: quality } }, version: 0 }),
  );
  const store = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().byHost.host).toEqual(quality);
  expect(store.getState().viewingByHost).toEqual({});
  store.getState().updateViewing("host", { fit: "cover" });
  expect(store.getState().byHost.host).toEqual(quality);
});

test("existing viewing records retain choices and default new input options off", async () => {
  const storage = memory();
  const {
    captureSystemShortcuts,
    swapMouseButtons,
    reverseScrolling,
    capturedMouse,
    sendPenTouch,
    preferModernCodecs,
    ...old
  } = DEFAULT_DESKTOP_VIEWING;
  storage.data.set(
    "amble-desktop-quality-v1",
    JSON.stringify({
      version: 0,
      state: { byHost: {}, viewingByHost: { host: { ...old, zoom: 2, pointerMode: "trackpad" } } },
    }),
  );
  const store = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().viewingByHost.host).toEqual({
    ...DEFAULT_DESKTOP_VIEWING,
    zoom: 2,
    pointerMode: "trackpad",
  });
  expect(
    captureSystemShortcuts ||
      swapMouseButtons ||
      reverseScrolling ||
      capturedMouse ||
      sendPenTouch ||
      preferModernCodecs,
  ).toBe(false);
  expect(DEFAULT_DESKTOP_VIEWING.preferModernCodecs).toBe(false);
});
