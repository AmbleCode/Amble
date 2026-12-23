import { expect, test, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
import { createDesktopQualityPreferences } from "./store";
import { DEFAULT_DESKTOP_VIEWING, DesktopViewingPreferenceSchema } from "./viewing-model";
import { remoteAudioQualityResources } from "@/i18n/resources/remote-audio-quality";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: async (key: string) => {
      data.delete(key);
    },
  };
}

test("audio quality defaults to the host's current audio", () => {
  expect(DEFAULT_DESKTOP_VIEWING.audioQuality).toBe("default");
});

test("a preference saved before this setting existed reads as the default", () => {
  const { audioQuality: _omitted, ...saved } = DEFAULT_DESKTOP_VIEWING;
  expect(DesktopViewingPreferenceSchema.parse(saved).audioQuality).toBe("default");
});

test("an unknown saved tier falls back instead of dropping the other viewing choices", () => {
  const parsed = DesktopViewingPreferenceSchema.parse({
    ...DEFAULT_DESKTOP_VIEWING,
    zoom: 2,
    audioQuality: "surround",
  });
  expect(parsed.audioQuality).toBe("default");
  expect(parsed.zoom).toBe(2);
});

test("the chosen tier is kept per host across a restart", async () => {
  const storage = memory();
  const store = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  store.getState().updateViewing("host-a", { audioQuality: "highest" });
  const reopened = createDesktopQualityPreferences(storage);
  await vi.waitFor(() => expect(reopened.persist.hasHydrated()).toBe(true));
  expect(reopened.getState().viewingByHost["host-a"]?.audioQuality).toBe("highest");
  expect(reopened.getState().viewingByHost["host-b"]).toBeUndefined();
});

test("every locale words every choice and the note, with the same figures", () => {
  const english = remoteAudioQualityResources.en;
  expect(Object.keys(remoteAudioQualityResources).sort()).toEqual(
    ["ar", "en", "es", "fr", "ja", "ko", "pt-BR", "ru", "uk", "zh-CN"].sort(),
  );
  for (const [locale, strings] of Object.entries(remoteAudioQualityResources)) {
    expect(Object.keys(strings).sort(), locale).toEqual(Object.keys(english).sort());
    for (const value of Object.values(strings)) expect(value, locale).toBeTruthy();
    for (const tier of ["stereo", "high", "highest"] as const) {
      const figure = english[tier].match(/\d+/)![0];
      expect(strings[tier], `${locale} ${tier}`).toContain(figure);
    }
  }
});
