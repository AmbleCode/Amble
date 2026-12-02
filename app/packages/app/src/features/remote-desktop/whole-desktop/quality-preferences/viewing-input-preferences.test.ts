import { expect, test, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
import { createDesktopQualityPreferences } from "./store";
import { DEFAULT_DESKTOP_VIEWING, DesktopViewingPreferenceSchema } from "./viewing-model";
import { trackpadSensitivityScale } from "../trackpad-sensitivity/model";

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

test("legacy viewing choices retain full stats, zoom and pointer mode with normal speed and compact stats off", async () => {
  const { trackpadSensitivity, showCompactStats, showKeyboardTools, ...legacy } =
    DEFAULT_DESKTOP_VIEWING;
  expect([trackpadSensitivity, showCompactStats, showKeyboardTools]).toEqual([
    "normal",
    false,
    false,
  ]);
  const storage = memory();
  storage.data.set(
    "amble-desktop-quality-v1",
    JSON.stringify({
      version: 0,
      state: {
        byHost: {},
        viewingByHost: { host: { ...legacy, zoom: 2, pointerMode: "trackpad", showStats: true } },
      },
    }),
  );
  const store = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  expect(store.getState().viewingByHost.host).toEqual({
    ...DEFAULT_DESKTOP_VIEWING,
    zoom: 2,
    pointerMode: "trackpad",
    showStats: true,
  });
  expect(trackpadSensitivityScale(store.getState().viewingByHost.host.trackpadSensitivity)).toBe(1);
});

test.each(["unknown", 0, 1000, null, { sessionId: "not-a-preference" }])(
  "malformed saved sensitivity %j defaults only the speed and preserves other viewing choices",
  async (trackpadSensitivity) => {
    const storage = memory();
    storage.data.set(
      "amble-desktop-quality-v1",
      JSON.stringify({
        version: 0,
        state: {
          byHost: {},
          viewingByHost: {
            host: {
              ...DEFAULT_DESKTOP_VIEWING,
              zoom: 3,
              showStats: true,
              showCompactStats: true,
              trackpadSensitivity,
            },
          },
        },
      }),
    );
    const store = createDesktopQualityPreferences(storage);
    await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
    expect(store.getState().viewingByHost.host).toEqual({
      ...DEFAULT_DESKTOP_VIEWING,
      zoom: 3,
      showStats: true,
      showCompactStats: true,
    });
    store.getState().updateViewing("host", { fit: "cover" });
    expect(storage.data.get("amble-desktop-quality-v1")).not.toMatch(/sessionId|not-a-preference/);
  },
);

test("sensitivity and compact stats persist per host and device while full stats stay independent", async () => {
  const storage = memory();
  const store = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  store.getState().updateViewing("a", { trackpadSensitivity: "slower", showCompactStats: true });
  store.getState().updateViewing("b", { trackpadSensitivity: "faster", showStats: true });
  const reopened = createDesktopQualityPreferences(storage);
  const anotherDevice = createDesktopQualityPreferences(memory());
  await vi.waitFor(() => {
    expect(reopened.persist.hasHydrated()).toBe(true);
    expect(anotherDevice.persist.hasHydrated()).toBe(true);
  });
  expect(reopened.getState().viewingByHost).toEqual({
    a: { ...DEFAULT_DESKTOP_VIEWING, trackpadSensitivity: "slower", showCompactStats: true },
    b: { ...DEFAULT_DESKTOP_VIEWING, trackpadSensitivity: "faster", showStats: true },
  });
  expect(trackpadSensitivityScale(reopened.getState().viewingByHost.a.trackpadSensitivity)).toBe(
    0.5,
  );
  expect(trackpadSensitivityScale(reopened.getState().viewingByHost.b.trackpadSensitivity)).toBe(
    1.5,
  );
  expect(anotherDevice.getState().viewingByHost).toEqual({});
  expect(storage.data.get("amble-desktop-quality-v1")).not.toMatch(
    /sessionId|credential|token|control|consent/,
  );
});

test.each(["control", "sessionId", "consent", "sourceId", "token"])(
  "new presentation preferences cannot save authority field %s",
  (key) => {
    expect(
      DesktopViewingPreferenceSchema.safeParse({
        ...DEFAULT_DESKTOP_VIEWING,
        trackpadSensitivity: "faster",
        showCompactStats: true,
        [key]: true,
      }).success,
    ).toBe(false);
  },
);
