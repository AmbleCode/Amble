// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// test/notificationSound.test.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: the same three cases, run against Amble's choice, delivery and tones;
// Amble's tone names stand in for Hermes', and its tones are synthesized rather than files.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/desktop/host", () => ({ getDesktopHost: () => null }));
const playTone = vi.hoisted(() => vi.fn());
vi.mock("./player", () => ({ playTone }));

import { readNotificationSound, saveNotificationSound } from "./choice";
import { withChosenNotificationSound } from "./delivery";
import { TONE_IDS, toneDataUrl } from "./tones";

const items = new Map<string, string>();
beforeEach(() => {
  items.clear();
  playTone.mockReset();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
  vi.stubGlobal("Audio", function Audio() {});
  vi.stubGlobal("navigator", { userActivation: { hasBeenActive: true } });
});
afterEach(() => vi.unstubAllGlobals());

describe("notification sound", () => {
  it("is the system’s own until a tone is picked, and forgets one it doesn’t know", () => {
    expect(readNotificationSound()).toBe("system");
    saveNotificationSound("marimba");
    expect(readNotificationSound()).toBe("marimba");
    saveNotificationSound("system");
    expect(readNotificationSound()).toBe("system");
    items.set("amble-notification-sound-v1", "gong");
    expect(readNotificationSound()).toBe("system");
  });

  it.each([
    { pick: "system", given: { silent: false }, sent: { silent: false }, plays: null },
    { pick: "bell", given: { silent: false }, sent: { silent: true }, plays: "bell" },
    { pick: "chime", given: {}, sent: { silent: true }, plays: "chime" },
    { pick: "chime", given: { silent: true }, sent: { silent: true }, plays: null },
  ] as const)(
    "with $pick and $given sends $sent and plays $plays",
    async ({ pick, given, sent, plays }) => {
      saveNotificationSound(pick);
      const send = vi.fn(async () => true);
      await withChosenNotificationSound({ body: "b", ...given }, send);
      expect(send).toHaveBeenCalledWith({ body: "b", ...sent });
      expect(playTone.mock.calls).toEqual(plays ? [[plays]] : []);
    },
  );

  it("has audio for each of the six tones", () => {
    expect(TONE_IDS).toEqual(["chime", "ding", "bell", "marimba", "bubble", "soft"]);
    for (const tone of TONE_IDS) expect(toneDataUrl(tone)).toMatch(/^data:audio\/wav;base64,.+/);
  });
});
