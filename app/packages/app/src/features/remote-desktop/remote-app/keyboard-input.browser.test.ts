import { describe, expect, test, vi } from "vitest";
import { attachKeyboardInput } from "./keyboard-input";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

function surface() {
  const element = document.createElement("div");
  element.tabIndex = 0;
  document.body.append(element);
  return element;
}

function press(
  element: HTMLElement,
  type: "keydown" | "keyup",
  init: KeyboardEventInit & { key: string },
) {
  element.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
}

describe("attachKeyboardInput", () => {
  test("sends the physical code with the key when the browser reports one", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "a", code: "KeyA" });
    press(element, "keyup", { key: "a", code: "KeyA" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: false },
    ]);
    detach();
    element.remove();
  });

  test("omits the code so a viewer without it keeps the key-name-only wire shape", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "Enter" });
    press(element, "keyup", { key: "Enter" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "Enter", down: true },
      { kind: "key", key: "Enter", down: false },
    ]);
    detach();
    element.remove();
  });

  test("a keyup whose key changed under a modifier releases the remembered key", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "a", code: "KeyA" });
    // Shift is held, so the browser reports "A" for the same physical key.
    press(element, "keyup", { key: "A", code: "KeyA" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: false },
    ]);
    detach();
    element.remove();
  });

  test("a keyup that arrives without its code still ends the press by name", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "ArrowLeft", code: "ArrowLeft" });
    press(element, "keyup", { key: "ArrowLeft" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "ArrowLeft", code: "ArrowLeft", down: true },
      { kind: "key", key: "ArrowLeft", code: "ArrowLeft", down: false },
    ]);
    detach();
    element.remove();
  });

  test("keys that share a name stay separate so both shifts can be held", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "Shift", code: "ShiftLeft" });
    press(element, "keydown", { key: "Shift", code: "ShiftRight" });
    press(element, "keyup", { key: "Shift", code: "ShiftLeft" });
    press(element, "keyup", { key: "Shift", code: "ShiftRight" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true },
      { kind: "key", key: "Shift", code: "ShiftRight", down: true },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: false },
      { kind: "key", key: "Shift", code: "ShiftRight", down: false },
    ]);
    detach();
    element.remove();
  });

  test("left and right navigation and function modifiers carry their own codes", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    for (const [key, code] of [
      ["Home", "Home"],
      ["End", "End"],
      ["PageUp", "PageUp"],
      ["PageDown", "PageDown"],
      ["ContextMenu", "ContextMenu"],
      ["F5", "F5"],
      ["Control", "ControlRight"],
      ["Alt", "AltRight"],
      ["Meta", "MetaRight"],
      ["CapsLock", "CapsLock"],
      ["NumLock", "NumLock"],
      ["ScrollLock", "ScrollLock"],
      ["Pause", "Pause"],
      ["PrintScreen", "PrintScreen"],
      ["Insert", "Insert"],
      ["NumpadEnter", "NumpadEnter"],
      ["IntlBackslash", "IntlBackslash"],
    ] as const)
      press(element, "keydown", { key, code });
    expect(send.mock.calls.map(([event]) => event)).toEqual(
      expect.arrayContaining([
        { kind: "key", key: "F5", code: "F5", down: true },
        { kind: "key", key: "Control", code: "ControlRight", down: true },
        { kind: "key", key: "NumpadEnter", code: "NumpadEnter", down: true },
        { kind: "key", key: "IntlBackslash", code: "IntlBackslash", down: true },
      ]),
    );
    expect(send).toHaveBeenCalledTimes(17);
    detach();
    element.remove();
  });

  test("auto-repeat forwards every repeat but owns the press exactly once", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "a", code: "KeyA" });
    press(element, "keydown", { key: "a", code: "KeyA", repeat: true });
    // Shift is held now, so the repeated keydown reports "A".
    press(element, "keydown", { key: "A", code: "KeyA", repeat: true });
    press(element, "keyup", { key: "A", code: "KeyA" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: false },
    ]);
    detach();
    element.remove();
  });

  test("blur, hidden document and detach each release every held key once", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden" as DocumentVisibilityState);
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "a", code: "KeyA" });
    press(element, "keydown", { key: "Shift", code: "ShiftLeft" });
    element.dispatchEvent(new Event("blur"));
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true },
      { kind: "key", key: "a", code: "KeyA", down: false },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: false },
    ]);

    send.mockClear();
    press(element, "keydown", { key: "b", code: "KeyB" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "b", code: "KeyB", down: true },
      { kind: "key", key: "b", code: "KeyB", down: false },
    ]);

    send.mockClear();
    press(element, "keydown", { key: "c", code: "KeyC" });
    detach();
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "c", code: "KeyC", down: true },
      { kind: "key", key: "c", code: "KeyC", down: false },
    ]);
    press(element, "keydown", { key: "d", code: "KeyD" });
    expect(send).toHaveBeenCalledTimes(2);
    visibility.mockRestore();
    element.remove();
  });

  test("a hidden document releases held keys and a visible one does not", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden" as DocumentVisibilityState);

    press(element, "keydown", { key: "a", code: "KeyA" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(send).toHaveBeenCalledTimes(2);

    visibility.mockReturnValue("visible" as DocumentVisibilityState);
    press(element, "keydown", { key: "b", code: "KeyB" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(send).toHaveBeenCalledTimes(3);
    visibility.mockRestore();
    detach();
    element.remove();
  });

  test("window blur releases held keys, and composing input is never forwarded", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "a", code: "KeyA" });
    window.dispatchEvent(new Event("blur"));
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: false },
    ]);

    send.mockClear();
    press(element, "keydown", { key: "あ", isComposing: true });
    press(element, "keyup", { key: "あ" });
    expect(send).not.toHaveBeenCalled();

    send.mockClear();
    press(element, "keydown", { key: "x".repeat(65), code: "KeyX" });
    expect(send).not.toHaveBeenCalled();
    detach();
    element.remove();
  });

  test("a local escape still exits fullscreen, releases and blurs", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const blur = vi.spyOn(element, "blur");
    const detach = attachKeyboardInput(element, send, () => true);

    press(element, "keydown", { key: "a", code: "KeyA" });
    press(element, "keydown", { key: "Escape", code: "Escape" });
    expect(blur).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: false },
    ]);
    detach();
    element.remove();
  });

  test("escape without a local handler is forwarded like any other key", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const blur = vi.spyOn(element, "blur");
    const detach = attachKeyboardInput(element, send, () => false);

    press(element, "keydown", { key: "Escape", code: "Escape" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "Escape", code: "Escape", down: true },
      { kind: "key", key: "Escape", code: "Escape", down: false },
    ]);
    expect(blur).toHaveBeenCalledTimes(1);
    detach();
    element.remove();
  });

  test("a name-fallback keyup releases the stored identity, leaving no stuck key", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    // Pressed by physical code, released without one: the stored "code:KeyA"
    // entry must be the entry that goes away, not a synthetic "key:a" one.
    press(element, "keydown", { key: "a", code: "KeyA" });
    press(element, "keyup", { key: "a" });
    element.dispatchEvent(new Event("blur"));
    detach();
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: false },
    ]);

    send.mockClear();
    const second = surface();
    const detachSecond = attachKeyboardInput(second, send);
    press(second, "keydown", { key: "a", code: "KeyA" });
    press(second, "keyup", { key: "a", code: "KeyA" });
    expect(send).toHaveBeenCalledTimes(2);
    detachSecond();
    second.remove();
    element.remove();
  });

  test("Unidentified is treated as absent so separate presses stay separate", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "a", code: "Unidentified" });
    press(element, "keydown", { key: "b", code: "Unidentified" });
    press(element, "keyup", { key: "a", code: "Unidentified" });
    press(element, "keyup", { key: "b", code: "Unidentified" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", down: true },
      { kind: "key", key: "b", down: true },
      { kind: "key", key: "a", down: false },
      { kind: "key", key: "b", down: false },
    ]);
    detach();
    element.remove();
  });

  test("a keyup with a different valid code never releases a same-named key", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "Shift", code: "ShiftLeft" });
    press(element, "keyup", { key: "Shift", code: "ShiftRight" });
    expect(send).toHaveBeenCalledTimes(1);
    press(element, "keyup", { key: "Shift", code: "ShiftLeft" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: false },
    ]);
    detach();
    element.remove();
  });

  test("a codeless keyup releases every same-named press when both are held", () => {
    const send = vi.fn<(event: StreamInputEvent) => void>();
    const element = surface();
    const detach = attachKeyboardInput(element, send);

    press(element, "keydown", { key: "Shift", code: "ShiftLeft" });
    press(element, "keydown", { key: "Shift", code: "ShiftRight" });
    // No code on the release: both presses share a name, so neither may be
    // left down.
    press(element, "keyup", { key: "Shift" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "Shift", code: "ShiftLeft", down: true },
      { kind: "key", key: "Shift", code: "ShiftRight", down: true },
      { kind: "key", key: "Shift", code: "ShiftLeft", down: false },
      { kind: "key", key: "Shift", code: "ShiftRight", down: false },
    ]);
    detach();
    element.remove();
  });

  test("a null element is a no-op detach", () => {
    expect(() => attachKeyboardInput(null, vi.fn())()).not.toThrow();
  });
});
