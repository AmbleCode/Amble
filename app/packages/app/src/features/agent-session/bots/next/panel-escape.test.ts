import { afterEach, describe, expect, it, vi } from "vitest";
import { createActionRegistry, createActionScopeStore } from "@/actions";
import { CORE_BINDINGS } from "@/core-actions/internal/bindings";
import type { KeyboardFocusScope } from "@/keyboard/internal/key-event";
import { createKeybindingRegistry } from "@/keyboard/internal/keybinding-registry";
import { overlays } from "@/keyboard/internal/overlays";
import { closeBotPanelOnEscape, isBotPanelOnScreen } from "./panel-escape";

const editor = vi.hoisted(() => ({ current: null as { value: string } | null }));
vi.mock("@/keyboard/focus-scope", () => ({ getFocusedEditor: () => editor.current }));

afterEach(() => {
  editor.current = null;
});

describe("Escape and the Bot sidebar", () => {
  it("closes it when nothing else wants the key", () => {
    const close = vi.fn();
    expect(closeBotPanelOnEscape(close)).toBeUndefined();
    expect(close).toHaveBeenCalledOnce();
  });

  it("closes it from an empty input", () => {
    editor.current = { value: "" };
    const close = vi.fn();
    closeBotPanelOnEscape(close);
    expect(close).toHaveBeenCalledOnce();
  });

  it("leaves it open while a draft has focus", () => {
    editor.current = { value: "/he" };
    const close = vi.fn();
    expect(closeBotPanelOnEscape(close)).toEqual({ handled: false });
    expect(close).not.toHaveBeenCalled();
  });

  it("leaves it open behind a sheet or menu", () => {
    const remove = overlays.register({
      manageFocus: true,
      getLayer: () => 1,
      getKeys: () => [],
      onKeyDown: () => false,
    });
    const close = vi.fn();
    expect(closeBotPanelOnEscape(close)).toEqual({ handled: false });
    expect(close).not.toHaveBeenCalled();
    remove();
  });

  it("is only live while the sidebar is on screen", () => {
    const place = {
      size: "compact",
      home: null,
      dot: { id: "a" },
      panel: { dotId: "a" },
      covering: [false],
      chatPushed: true,
    } as const;
    expect(isBotPanelOnScreen(place)).toBe(true);
    expect(isBotPanelOnScreen({ ...place, panel: null })).toBe(false);
    expect(isBotPanelOnScreen({ ...place, focused: false })).toBe(false);
    expect(isBotPanelOnScreen({ ...place, home: {} })).toBe(false);
    expect(isBotPanelOnScreen({ ...place, covering: [true] })).toBe(false);
    expect(isBotPanelOnScreen({ ...place, chatPushed: false })).toBe(false);
    expect(isBotPanelOnScreen({ ...place, size: "wide", covering: [true] })).toBe(true);
  });

  function pressEscape(input: { running: boolean; focusScope: KeyboardFocusScope }) {
    const scopes = createActionScopeStore();
    const actions = createActionRegistry({ scopes });
    const keybindings = createKeybindingRegistry({ actions, scopes });
    for (const binding of CORE_BINDINGS) {
      if (binding.id === "agent-interrupt") keybindings.registerBinding(binding);
    }
    const close = vi.fn();
    const interrupt = vi.fn();
    actions.registerHandler("paseo/agent.interrupt", () => closeBotPanelOnEscape(close));
    const composer = scopes.activate("composer");
    actions.registerHandler(
      "paseo/agent.interrupt",
      () => (input.running ? interrupt() : { handled: false }),
      { scope: composer },
    );
    keybindings.dispatchKeyDown(
      {
        key: "Escape",
        code: "Escape",
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        repeat: false,
      },
      {
        isMac: false,
        usesDesktopBindings: true,
        commandCenterOpen: false,
        focusScope: input.focusScope,
      },
    );
    return { close, interrupt };
  }

  it("lets a running turn take the key first", () => {
    const { close, interrupt } = pressEscape({ running: true, focusScope: "message-input" });
    expect(interrupt).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
  });

  it("closes it when the composer declines", () => {
    expect(pressEscape({ running: false, focusScope: "message-input" }).close).toHaveBeenCalled();
  });

  it.each(["terminal", "editable", "remote-desktop"] as const)("never sees it in %s", (scope) => {
    expect(pressEscape({ running: false, focusScope: scope }).close).not.toHaveBeenCalled();
  });
});
