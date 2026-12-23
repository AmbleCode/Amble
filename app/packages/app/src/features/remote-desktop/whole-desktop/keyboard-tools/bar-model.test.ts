import { describe, expect, test, vi } from "vitest";
import { TERMINAL_VIRTUAL_KEY_BUTTONS } from "@/terminal/runtime/terminal-key-dispatch";
import {
  TERMINAL_VIRTUAL_KEYBOARD_ROWS,
  TERMINAL_VIRTUAL_KEYBOARD_THREE_COLUMN_ROWS,
  TERMINAL_VIRTUAL_KEYBOARD_WIDE_ROWS,
} from "@/terminal/runtime/terminal-virtual-keyboard";
import { createKeyboardToolsController } from "./controller";
import {
  REMOTE_PASTE_KEY,
  getDesktopKeyBarControlId,
  pasteChord,
  remoteKeyFor,
  remoteModifierFor,
  resolveKeyBarEnabled,
  resolveDesktopKeyBarRows,
  type DesktopKeyBarControl,
} from "./bar-model";
import type { KeyboardToolSender, KeyboardToolsAdmission } from "./types";

const ids = (rows: readonly (readonly DesktopKeyBarControl[])[]) =>
  rows.map((row) => row.map(getDesktopKeyBarControlId));
const terminalIds = (rows: readonly (readonly { type: string }[])[]) =>
  rows.map((row) => row.map((control) => getDesktopKeyBarControlId(control as never)));
const withoutAdditions = (rows: readonly (readonly DesktopKeyBarControl[])[]) =>
  rows
    .map((row) => row.filter((control) => control.type !== "meta" && control.type !== "tools"))
    .filter((row) => row.length > 0);

describe("desktop key bar rows", () => {
  test("a phone-width bar is the terminal's two rows plus Meta and Keyboard tools", () => {
    const rows = resolveDesktopKeyBarRows({
      availableWidth: 390,
      fontScale: 1,
      canToggleKeyboard: true,
    });
    expect(ids(rows)).toEqual([
      [
        "desktop-key-esc",
        "desktop-key-tab",
        "desktop-key-ctrl",
        "desktop-key-up",
        "desktop-key-shift",
        "desktop-key-meta",
        "desktop-key-keyboard-toggle",
      ],
      [
        "desktop-key-alt",
        "desktop-key-paste",
        "desktop-key-left",
        "desktop-key-down",
        "desktop-key-right",
        "desktop-key-enter",
        "desktop-key-tools",
      ],
    ]);
    // The terminal's own controls keep their order and rows.
    expect(ids(withoutAdditions(rows))).toEqual(terminalIds(TERMINAL_VIRTUAL_KEYBOARD_ROWS));
  });

  test("narrow width or large text moves Meta and Keyboard tools to a third row", () => {
    for (const input of [
      { availableWidth: 320, fontScale: 1 },
      { availableWidth: 390, fontScale: 1.4 },
    ]) {
      const rows = resolveDesktopKeyBarRows({ ...input, canToggleKeyboard: true });
      expect(rows).toHaveLength(3);
      expect(ids([rows[2]])).toEqual([["desktop-key-meta", "desktop-key-tools"]]);
      expect(ids(rows.slice(0, 2))).toEqual(terminalIds(TERMINAL_VIRTUAL_KEYBOARD_ROWS));
    }
  });

  test("an unmeasured bar starts on the two-row layout", () => {
    const rows = resolveDesktopKeyBarRows({
      availableWidth: 0,
      fontScale: 1,
      canToggleKeyboard: true,
    });
    const measuredPhoneRows = resolveDesktopKeyBarRows({
      availableWidth: 390,
      fontScale: 1,
      canToggleKeyboard: true,
    });
    expect(ids(rows)).toEqual(ids(measuredPhoneRows));
  });

  test("a very narrow bar follows the terminal's columns and adds one row", () => {
    const rows = resolveDesktopKeyBarRows({
      availableWidth: 280,
      fontScale: 1,
      canToggleKeyboard: true,
    });
    expect(ids(rows.slice(0, -1))).toEqual(
      terminalIds(TERMINAL_VIRTUAL_KEYBOARD_THREE_COLUMN_ROWS),
    );
    expect(ids(rows.slice(-1))).toEqual([["desktop-key-meta", "desktop-key-tools"]]);
  });

  test("a tablet-width bar is the terminal's single row", () => {
    const rows = resolveDesktopKeyBarRows({
      availableWidth: 820,
      fontScale: 1,
      canToggleKeyboard: true,
    });
    expect(rows).toHaveLength(1);
    expect(ids(withoutAdditions(rows))).toEqual(terminalIds(TERMINAL_VIRTUAL_KEYBOARD_WIDE_ROWS));
    expect(rows[0].map((control) => control.type)).toContain("meta");
    expect(rows[0].at(-1)?.type).toBe("tools");
  });

  test("a viewer without a text field offers no keyboard toggle", () => {
    for (const availableWidth of [280, 320, 390, 820]) {
      const rows = resolveDesktopKeyBarRows({
        availableWidth,
        fontScale: 1,
        canToggleKeyboard: false,
      });
      expect(rows.flat().some((control) => control.type === "keyboardToggle")).toBe(false);
      expect(rows.flat().some((control) => control.type === "tools")).toBe(true);
    }
  });

  test("Ctrl+Alt+Del exists only when the computer granted it, in a row of its own", () => {
    for (const availableWidth of [0, 320, 390, 820]) {
      const input = { availableWidth, fontScale: 1, canToggleKeyboard: true };
      const without = resolveDesktopKeyBarRows(input);
      expect(without.flat().some((control) => control.type === "secureAttention")).toBe(false);
      expect(
        resolveDesktopKeyBarRows({ ...input, secureAttention: false })
          .flat()
          .some((control) => control.type === "secureAttention"),
      ).toBe(false);
      const granted = resolveDesktopKeyBarRows({ ...input, secureAttention: true });
      // Every other key keeps its row and place; only one row is added.
      expect(ids(granted.slice(0, -1))).toEqual(ids(without));
      expect(ids(granted.slice(-1))).toEqual([["desktop-key-secure-attention"]]);
    }
  });

  test("every control has a distinct id that cannot collide with the terminal's", () => {
    for (const availableWidth of [390, 320, 820]) {
      const rows = resolveDesktopKeyBarRows({
        availableWidth,
        fontScale: 1,
        canToggleKeyboard: true,
      });
      for (const row of ids(rows)) {
        expect(new Set(row).size).toBe(row.length);
        expect(row.every((id) => id.startsWith("desktop-key-"))).toBe(true);
      }
    }
  });
});

describe("terminal key to remote key", () => {
  test("every terminal key bar button stands for a remote key with the same key value", () => {
    for (const button of Object.values(TERMINAL_VIRTUAL_KEY_BUTTONS)) {
      const remote = remoteKeyFor(button);
      expect(remote.key).toBe(button.key);
      expect(remote.code.length).toBeGreaterThan(0);
    }
    expect(remoteKeyFor(TERMINAL_VIRTUAL_KEY_BUTTONS.esc)).toMatchObject({
      key: "Escape",
      code: "Escape",
    });
    expect(remoteKeyFor(TERMINAL_VIRTUAL_KEY_BUTTONS.up)).toMatchObject({
      key: "ArrowUp",
      code: "ArrowUp",
    });
    expect(remoteKeyFor(TERMINAL_VIRTUAL_KEY_BUTTONS.space)).toMatchObject({
      key: " ",
      code: "Space",
    });
  });

  test("terminal modifiers become the remote modifiers", () => {
    expect(remoteModifierFor("ctrl")).toBe("Control");
    expect(remoteModifierFor("alt")).toBe("Alt");
    expect(remoteModifierFor("shift")).toBe("Shift");
  });

  test("paste uses the chosen modifiers, and Ctrl when none is chosen", () => {
    expect(pasteChord([])).toEqual(["Control"]);
    expect(pasteChord(["Meta"])).toEqual(["Meta"]);
    expect(pasteChord(["Control", "Shift"])).toEqual(["Control", "Shift"]);
    // A computer reported as macOS pastes with Command; a chosen modifier still wins.
    expect(pasteChord([], "macos")).toEqual(["Meta"]);
    expect(pasteChord([], "windows")).toEqual(["Control"]);
    expect(pasteChord([], "linux")).toEqual(["Control"]);
    expect(pasteChord([], null)).toEqual(["Control"]);
    expect(pasteChord(["Control"], "macos")).toEqual(["Control"]);
    expect(REMOTE_PASTE_KEY).toMatchObject({ key: "v", code: "KeyV" });
  });
});

function barController() {
  const admission: KeyboardToolsAdmission = {
    generation: "bar-a",
    connected: true,
    controlAllowed: true,
    ready: true,
  };
  const state = { admission, active: true };
  const send = vi.fn<KeyboardToolSender>();
  const controller = createKeyboardToolsController({
    generation: "bar-a",
    getAdmission: () => state.admission,
    getSender: () => send,
    isActive: () => state.active,
  });
  const events = () =>
    send.mock.calls.map(([event]) => `${event.key}:${event.down ? "down" : "up"}`);
  return { controller, send, state, events };
}

describe("bar presses through the shared controller", () => {
  test("a sticky modifier applies to one key, is consumed, and is released after it", () => {
    const { controller, events } = barController();
    expect(controller.toggleModifier(remoteModifierFor("ctrl"))).toBe(true);
    expect(controller.press(remoteKeyFor(TERMINAL_VIRTUAL_KEY_BUTTONS.up))).toBe("queued");
    expect(events()).toEqual(["Control:down", "ArrowUp:down", "ArrowUp:up", "Control:up"]);
    expect(controller.getSelection()).toEqual([]);
    controller.press(remoteKeyFor(TERMINAL_VIRTUAL_KEY_BUTTONS.tab));
    expect(events().slice(4)).toEqual(["Tab:down", "Tab:up"]);
  });

  test("tapping a modifier twice clears it before any key is sent", () => {
    const { controller, send } = barController();
    controller.toggleModifier("Alt");
    controller.toggleModifier("Alt");
    expect(controller.getSelection()).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  test("Meta joins the other modifiers in a fixed order and is released last", () => {
    const { controller, events } = barController();
    controller.toggleModifier("Meta");
    controller.toggleModifier("Shift");
    controller.toggleModifier("Control");
    expect(controller.getSelection()).toEqual(["Control", "Shift", "Meta"]);
    controller.press(remoteKeyFor(TERMINAL_VIRTUAL_KEY_BUTTONS.enter));
    expect(events()).toEqual([
      "Control:down",
      "Shift:down",
      "Meta:down",
      "Enter:down",
      "Enter:up",
      "Meta:up",
      "Shift:up",
      "Control:up",
    ]);
  });

  test("Paste sends the host's paste shortcut with Ctrl, or with a chosen Meta for a Mac", () => {
    const { controller, events } = barController();
    controller.press(REMOTE_PASTE_KEY, pasteChord(controller.getSelection()));
    expect(events()).toEqual(["Control:down", "v:down", "v:up", "Control:up"]);
    controller.toggleModifier("Meta");
    controller.press(REMOTE_PASTE_KEY, pasteChord(controller.getSelection()));
    expect(events().slice(4)).toEqual(["Meta:down", "v:down", "v:up", "Meta:up"]);
    expect(controller.getSelection()).toEqual([]);
  });

  test("view-only, no grant, not ready or another session sends nothing and clears modifiers", () => {
    for (const change of [
      { controlAllowed: false },
      { ready: false },
      { connected: false },
      { generation: "bar-b" },
      { generation: null },
    ] as const) {
      const { controller, send, state } = barController();
      expect(controller.toggleModifier("Control")).toBe(true);
      state.admission = { ...state.admission, ...change };
      expect(controller.press(remoteKeyFor(TERMINAL_VIRTUAL_KEY_BUTTONS.esc))).toBe("unavailable");
      expect(send).not.toHaveBeenCalled();
      expect(controller.getSelection()).toEqual([]);
      expect(controller.toggleModifier("Shift")).toBe(false);
    }
  });

  test("a bar that is not active, such as while the sheet owns input, sends nothing", () => {
    const { controller, send, state } = barController();
    state.active = false;
    expect(controller.press(remoteKeyFor(TERMINAL_VIRTUAL_KEY_BUTTONS.enter))).toBe("unavailable");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("when the bar is on", () => {
  test("by default at phone width or on touch unless turned off, and by opt-in elsewhere", () => {
    expect(resolveKeyBarEnabled({ bySize: true, hidden: false, optIn: false })).toBe(true);
    expect(resolveKeyBarEnabled({ bySize: true, hidden: true, optIn: true })).toBe(false);
    expect(resolveKeyBarEnabled({ bySize: false, hidden: false, optIn: false })).toBe(false);
    expect(resolveKeyBarEnabled({ bySize: false, hidden: true, optIn: true })).toBe(true);
  });
});
