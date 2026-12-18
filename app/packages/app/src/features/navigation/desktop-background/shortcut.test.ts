import { describe, expect, it } from "vitest";
import { shortcutFromEvent, shortcutLabel } from "./shortcut";

function press(key: string, code: string, modifiers: Partial<Record<string, boolean>> = {}) {
  return {
    key,
    code,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    ...modifiers,
  };
}

describe("shortcutFromEvent", () => {
  it("reads the typed letter, and the key's place when Option types a symbol", () => {
    expect(shortcutFromEvent(press("z", "KeyY", { ctrlKey: true }), false)).toBe("Ctrl+Z");
    expect(shortcutFromEvent(press("\u00e5", "KeyA", { altKey: true }), true)).toBe("Alt+A");
    expect(shortcutFromEvent(press(" ", "Space", { ctrlKey: true, altKey: true }), false)).toBe(
      "Ctrl+Alt+Space",
    );
  });

  it("waits for a modifier, and ignores the number pad", () => {
    expect(shortcutFromEvent(press("Control", "ControlLeft", { ctrlKey: true }), false)).toBeNull();
    expect(shortcutFromEvent(press("A", "KeyA", { shiftKey: true }), false)).toBeNull();
    expect(shortcutFromEvent(press("1", "Numpad1", { ctrlKey: true }), false)).toBeNull();
    expect(shortcutFromEvent(press("F9", "F9"), false)).toBe("F9");
  });

  it("writes keys the way each system does", () => {
    expect(shortcutLabel("Alt+Space", "darwin")).toBe("\u2325Space");
    expect(shortcutLabel("Super+Return", "win32")).toBe("Win+Enter");
  });
});
