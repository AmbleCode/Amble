import { describe, expect, it } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { BOT_PANEL_PREFERENCE_KEY, createBotPanelPreference } from "./panel-preference";

function memory(initial?: string, failWrites = false): StateStorage & { value: string | null } {
  const store = {
    value: initial ?? null,
    getItem: async () => store.value,
    setItem: async (_name: string, value: string) => {
      if (failWrites) throw new Error("disk full");
      store.value = value;
    },
    removeItem: async () => {
      store.value = null;
    },
  };
  return store;
}

describe("bot panel preference", () => {
  it("starts closed and remembers the docked choice for the next launch", async () => {
    const storage = memory();
    const first = createBotPanelPreference(storage);
    expect(first.getSnapshot()).toBe(false);
    await first.setDocked(true);
    expect(JSON.parse(storage.value!)).toEqual({ docked: true });

    const second = createBotPanelPreference(storage);
    await second.whenReady();
    expect(second.getSnapshot()).toBe(true);
  });

  it("fails closed on unreadable or invalid storage", async () => {
    for (const raw of ["not json", '{"docked":"yes"}', '{"docked":true,"extra":1}']) {
      const preference = createBotPanelPreference(memory(raw));
      await preference.whenReady();
      expect(preference.getSnapshot()).toBe(false);
    }
  });

  it("keeps a click made before the stored value arrived", async () => {
    const storage = memory(JSON.stringify({ docked: true }));
    const preference = createBotPanelPreference(storage);
    await preference.setDocked(false);
    expect(preference.getSnapshot()).toBe(false);
    expect(storage.value).toBe(JSON.stringify({ docked: false }));
  });

  it("keeps the choice for this run when saving fails", async () => {
    const preference = createBotPanelPreference(memory(undefined, true));
    await preference.setDocked(true);
    expect(preference.getSnapshot()).toBe(true);
  });

  it("notifies subscribers only when the value changes", async () => {
    const preference = createBotPanelPreference(memory());
    let calls = 0;
    const off = preference.subscribe(() => {
      calls += 1;
    });
    await preference.setDocked(true);
    await preference.setDocked(true);
    await preference.setDocked(false);
    off();
    expect(calls).toBe(2);
    expect(BOT_PANEL_PREFERENCE_KEY).toBe("amble-chords-bot-panel-v1");
  });
});
