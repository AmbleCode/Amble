/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/storage/legacy-key-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));

import { DOTS_STORAGE_KEY } from "../repository";
import { setKeyStoreForTests, UI_KEY } from "../seams/storage";
import {
  loadBotsLayout,
  resetBotsLayoutForTests,
  setDeviceBotsLayout,
  useBotsLayoutPreference,
  useChosenBotsLayout,
} from "./switch";

let saved: Record<string, string>;
let failReads = false;
let failWrites = false;

beforeEach(() => {
  saved = {};
  failReads = false;
  failWrites = false;
  resetBotsLayoutForTests();
  setKeyStoreForTests({
    getItem: async (key) => {
      if (failReads) throw new Error("unreadable");
      return saved[key] ?? null;
    },
    setItem: async (key, value) => {
      if (failWrites) throw new Error("full");
      saved[key] = value;
    },
  });
});
afterEach(() => resetBotsLayoutForTests());

describe("the Bots layout switch", () => {
  it("is the new layout on a device that saved nothing, or saved something unreadable", async () => {
    await loadBotsLayout();
    expect(renderHook(() => useChosenBotsLayout()).result.current).toBe("next");
    resetBotsLayoutForTests();
    saved[UI_KEY] = "{";
    await loadBotsLayout();
    expect(renderHook(() => useChosenBotsLayout()).result.current).toBe("next");
    resetBotsLayoutForTests();
    failReads = true;
    await loadBotsLayout();
    expect(renderHook(() => useChosenBotsLayout()).result.current).toBe("next");
  });

  it("is the previous layout where this device saved that choice", async () => {
    saved[UI_KEY] = JSON.stringify({ version: 1, layout: "current" });
    await loadBotsLayout();
    expect(renderHook(() => useChosenBotsLayout()).result.current).toBe("current");
  });

  it("goes to the previous layout for this session from /dots?ui=current, saving nothing, and back from ui=next", async () => {
    await loadBotsLayout();
    const route = renderHook(({ ui }: { ui?: string }) => useChosenBotsLayout(ui), {
      initialProps: { ui: "current" as string | undefined },
    });
    expect(route.result.current).toBe("current");
    // The link's choice holds after its parameters change, for the rest of the session.
    route.rerender({ ui: undefined });
    expect(route.result.current).toBe("current");
    route.rerender({ ui: "something else" });
    expect(route.result.current).toBe("current");
    route.rerender({ ui: "next" });
    expect(route.result.current).toBe("next");
    route.rerender({ ui: undefined });
    expect(route.result.current).toBe("next");
    expect(saved).toEqual({});
  });

  it("saves the setting under its own key only, never in the Bots document", async () => {
    saved[DOTS_STORAGE_KEY] = "older release data";
    await loadBotsLayout();
    const route = renderHook(() => useChosenBotsLayout());
    const row = renderHook(() => useBotsLayoutPreference());
    expect(row.result.current).toEqual({ on: true, loaded: true });
    await act(() => setDeviceBotsLayout("current"));
    expect(route.result.current).toBe("current");
    expect(row.result.current.on).toBe(false);
    expect(saved).toEqual({
      [DOTS_STORAGE_KEY]: "older release data",
      [UI_KEY]: JSON.stringify({ version: 1, layout: "current" }),
    });
    await act(() => setDeviceBotsLayout("next"));
    expect(route.result.current).toBe("next");
    expect(saved[DOTS_STORAGE_KEY]).toBe("older release data");
  });

  it("changes nothing when the device cannot save the choice", async () => {
    await loadBotsLayout();
    const route = renderHook(() => useChosenBotsLayout());
    failWrites = true;
    await expect(setDeviceBotsLayout("current")).rejects.toThrow("full");
    expect(route.result.current).toBe("next");
    expect(saved).toEqual({});
  });

  it("lets a saved setting replace a link's choice for the session", async () => {
    await loadBotsLayout();
    const route = renderHook(({ ui }: { ui?: string }) => useChosenBotsLayout(ui), {
      initialProps: { ui: "current" as string | undefined },
    });
    route.rerender({ ui: undefined });
    await act(() => setDeviceBotsLayout("next"));
    expect(route.result.current).toBe("next");
  });
});
