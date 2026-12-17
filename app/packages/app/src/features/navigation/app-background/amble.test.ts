// Amble's own tests for the background setting: what Hermes Conduit has no test for.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/storage/legacy-key-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

import { appBackgroundResources } from "@/i18n/resources/app-background";
import { darkTheme, lightTheme } from "@/styles/theme";
import {
  DEFAULT_BACKGROUND,
  glowForBot,
  isApplied,
  normalizeBackground,
  setBotGlow,
  setGlow,
  setKind,
} from "./background";
import { GROUND_HEX, INK } from "./contrast";
import { createBackgroundStore } from "./store";

describe("Amble's background setting", () => {
  it.each([
    ["dark", darkTheme],
    ["light", lightTheme],
  ] as const)("checks %s text against Amble's own theme colours", (mode, theme) => {
    expect(INK[mode]).toEqual({
      text: theme.colors.foreground,
      secondary: theme.colors.foregroundMuted,
    });
    expect(GROUND_HEX[mode]).toBe(theme.colors.surface0);
  });

  it("draws a glow in both modes, in the colour picked for it", () => {
    const glow = setKind(setGlow(DEFAULT_BACKGROUND, "#1098ad"), "glow");
    expect(glow.glow).toBe("#1098AD");
    expect(isApplied(glow, "dark") && isApplied(glow, "light")).toBe(true);
    expect(setGlow(glow, "teal")).toBe(glow);
  });

  it("gives each Bot its own glow, falling back to its avatar colour and then the app-wide glow", () => {
    const bot = { id: "writer", avatar: { color: "#10b981" } };
    expect(glowForBot(DEFAULT_BACKGROUND, bot)).toBe("#10B981");
    expect(glowForBot(DEFAULT_BACKGROUND, null)).toBe(DEFAULT_BACKGROUND.glow);
    expect(glowForBot(DEFAULT_BACKGROUND, { id: "plain" })).toBe(DEFAULT_BACKGROUND.glow);
    const picked = setBotGlow(DEFAULT_BACKGROUND, "writer", "#ff6b6b");
    expect(picked.botGlows).toEqual({ writer: "#FF6B6B" });
    expect(glowForBot(picked, bot)).toBe("#FF6B6B");
    expect(setBotGlow(picked, "writer", null).botGlows).toEqual({});
    expect(setBotGlow(picked, "writer", "red")).toBe(picked);
    expect(
      normalizeBackground({ botGlows: { writer: "#ff6b6b", bad: "nope", "": "#fff" } }).botGlows,
    ).toEqual({ writer: "#FF6B6B" });
  });

  it("drops a stored picture that is not a copy on this device", () => {
    expect(normalizeBackground({ picture: { uri: "https://example.com/a.jpg" } }).picture.uri).toBe(
      "",
    );
  });

  it("says so when the device cannot keep the choice, and still shows it", async () => {
    const store = createBackgroundStore({
      getItem: async () => null,
      setItem: async () => {
        throw new Error("quota");
      },
      removeItem: async () => {},
    });
    await store.persist.rehydrate();
    store.getState().update(setKind(DEFAULT_BACKGROUND, "glow"));
    await vi.waitFor(() => expect(store.getState().saveFailed).toBe(true));
    expect(store.getState().background.kind).toBe("glow");
  });

  const english = Object.keys(appBackgroundResources.en).sort();
  it.each(Object.entries(appBackgroundResources))("%s has every string", (_locale, strings) => {
    expect(Object.keys(strings).sort()).toEqual(english);
    expect(Object.values(strings).every((value) => value.trim().length > 0)).toBe(true);
  });
});
