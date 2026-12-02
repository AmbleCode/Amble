const VIRTUAL_KEYS: Readonly<Record<string, number>> = {
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  Shift: 16,
  Control: 17,
  Alt: 18,
  Pause: 19,
  CapsLock: 20,
  Escape: 27,
  PageUp: 33,
  PageDown: 34,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Insert: 45,
  Delete: 46,
  Meta: 91,
};
const MODIFIERS: Readonly<Record<string, number>> = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

/** Chromium requires virtual key codes for editing defaults, not only DOM key names. */
export class RenderedBrowserKeyboard {
  private held = new Map<string, number>();

  event(event: { action: "down" | "up"; key: string; code: string }) {
    const down = event.action === "down";
    const modifier = Object.hasOwn(MODIFIERS, event.key) ? MODIFIERS[event.key] : 0;
    if (modifier) {
      // At most two entries per modifier, regardless of a client's code string.
      const identity = `${event.key}${event.code.endsWith("Right") ? "Right" : "Left"}`;
      if (down) this.held.set(identity, modifier);
      else this.held.delete(identity);
    }
    let modifiers = 0;
    for (const heldModifier of this.held.values()) modifiers |= heldModifier;
    const windowsVirtualKeyCode = Object.hasOwn(VIRTUAL_KEYS, event.key)
      ? VIRTUAL_KEYS[event.key]
      : undefined;
    return {
      type: down ? "keyDown" : "keyUp",
      key: event.key,
      code: event.code,
      modifiers,
      ...(windowsVirtualKeyCode === undefined ? {} : { windowsVirtualKeyCode }),
      // Enter's keydown alone does not insert a line break or submit a form.
      ...(down && event.key === "Enter" ? { text: "\r" } : {}),
    };
  }
}
