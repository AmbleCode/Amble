import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { defaultQuickAskShortcut, isQuickAskShortcut } from "./accelerator.js";
import { shouldHideOnClose } from "./close-to-background.js";
import { createGlobalHotkey } from "./hotkey.js";
import { createPoppedOutWindowStore } from "./popped-out-windows.js";
import { quickAskBounds } from "./quick-ask-window.js";

function registry(taken: readonly string[] = []) {
  const held = new Set<string>();
  return {
    held,
    register: vi.fn((keys: string) => {
      if (taken.includes(keys)) return false;
      held.add(keys);
      return true;
    }),
    unregister: vi.fn((keys: string) => {
      held.delete(keys);
    }),
  };
}

describe("quick ask at a larger interface size", () => {
  it("grows with the page and stays on the display", () => {
    expect(quickAskBounds({ x: 0, y: 0, width: 800, height: 600 }, 1.5)).toEqual({
      x: 0,
      y: 200,
      width: 800,
      height: 192,
    });
  });
});

describe("quick ask shortcut", () => {
  it("accepts real shortcuts and refuses keys that typing could set off", () => {
    for (const keys of [defaultQuickAskShortcut("win32"), "Alt+Space", "Ctrl+Shift+\\", "F9"]) {
      expect(isQuickAskShortcut(keys), keys).toBe(true);
    }
    for (const keys of ["A", "Shift+A", "Ctrl+Ctrl+A", "Hyper+A", "Ctrl+", 7]) {
      expect(isQuickAskShortcut(keys), String(keys)).toBe(false);
    }
  });

  it("keeps the previous keys when another application holds the new ones", () => {
    const system = registry(["Ctrl+K"]);
    const hotkey = createGlobalHotkey(system, () => {});
    expect(hotkey.register("Ctrl+J")).toBe(true);
    expect(hotkey.change("Ctrl+K")).toBe(false);
    expect(hotkey.status()).toEqual({ accelerator: "Ctrl+J", registered: true });
    expect([...system.held]).toEqual(["Ctrl+J"]);
  });

  it("reports taken keys, and releases held ones while new keys are picked", () => {
    const system = registry(["Ctrl+K"]);
    const hotkey = createGlobalHotkey(system, () => {});
    expect(hotkey.register("Ctrl+K")).toBe(false);
    expect(hotkey.status()).toEqual({ accelerator: "Ctrl+K", registered: false });
    hotkey.register("Ctrl+J");
    hotkey.suspend();
    expect(system.held.size).toBe(0);
    hotkey.resume();
    expect([...system.held]).toEqual(["Ctrl+J"]);
    expect(hotkey.change(null)).toBe(true);
    expect(system.held.size).toBe(0);
  });
});

describe("closing the window", () => {
  it("hides only the last main window, and never during a quit", () => {
    const base = { keepRunning: true, quitting: false, otherMainWindows: false };
    expect(shouldHideOnClose(base)).toBe(true);
    expect(shouldHideOnClose({ ...base, keepRunning: false })).toBe(false);
    expect(shouldHideOnClose({ ...base, quitting: true })).toBe(false);
    expect(shouldHideOnClose({ ...base, otherMainWindows: true })).toBe(false);
  });
});

describe("window placement", () => {
  it("centres the quick ask window inside the work area", () => {
    expect(quickAskBounds({ x: 100, y: 0, width: 1920, height: 900 })).toEqual({
      x: 720,
      y: 300,
      width: 680,
      height: 128,
    });
  });

  it("reads back only well-formed popped-out windows", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "amble-popped-"));
    try {
      const store = createPoppedOutWindowStore(directory);
      expect(store.load()).toEqual([]);
      const window = {
        route: "/h/server/workspace/one",
        token: "00000000-0000-4000-8000-000000000000",
        bounds: { x: 1, y: 2, width: 800, height: 600 },
      };
      store.save([window]);
      expect(store.load()).toEqual([window]);
      writeFileSync(
        path.join(directory, "popped-out-windows.json"),
        JSON.stringify({ windows: [{ ...window, route: "https://example.com" }] }),
      );
      expect(store.load()).toEqual([]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
