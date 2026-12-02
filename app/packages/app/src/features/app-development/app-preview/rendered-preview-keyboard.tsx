import { createElement, useCallback, useEffect, useRef, type Ref } from "react";
import type { RenderedPreviewInput } from "./hosted-rendered-viewer";

// A disposable character gives software keyboards something to delete even
// after the preceding text has been sent to the host. It never crosses the wire.
const EMPTY_INPUT = "\u200b";

export function RenderedPreviewKeyboard({
  ref,
  send,
  onFocusChange,
}: {
  ref: Ref<HTMLTextAreaElement>;
  send(event: RenderedPreviewInput): void;
  onFocusChange(focused: boolean): void;
}) {
  const composing = useRef(false);
  const pressed = useRef(new Map<string, string>());
  const reset = (element: HTMLTextAreaElement) => {
    element.value = EMPTY_INPUT;
    element.setSelectionRange(EMPTY_INPUT.length, EMPTY_INPUT.length);
  };
  const tapKey = (key: string) => {
    send({ kind: "key", action: "down", key, code: key });
    send({ kind: "key", action: "up", key, code: key });
  };
  const commit = (element: HTMLTextAreaElement) => {
    const value = element.value;
    reset(element);
    if (!value) {
      tapKey("Backspace");
      return;
    }
    const text = value.startsWith(EMPTY_INPUT) ? value.slice(EMPTY_INPUT.length) : value;
    if (text === "\n") tapKey("Enter");
    else if (text) send({ kind: "text", text: text.slice(0, 4096) });
  };
  const release = useCallback(() => {
    for (const [code, key] of pressed.current) send({ kind: "key", action: "up", key, code });
    pressed.current.clear();
  }, [send]);
  useEffect(() => {
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("blur", release);
      release();
    };
  }, [release]);
  return createElement("textarea", {
    ref,
    "aria-label": "Interactive app preview keyboard input",
    defaultValue: EMPTY_INPUT,
    autoComplete: "off",
    autoCapitalize: "off",
    autoCorrect: "off",
    spellCheck: false,
    // This is an input bridge, not a second visible field or a toolbar control.
    // Keep it inside the viewport so focusing it cannot scroll the Studio pane.
    style: { position: "absolute", opacity: 0, width: 1, height: 1, padding: 0, border: 0 },
    onFocus: (event) => {
      reset(event.currentTarget);
      onFocusChange(true);
    },
    onBlur: (event) => {
      release();
      composing.current = false;
      reset(event.currentTarget);
      onFocusChange(false);
    },
    onCompositionStart: () => {
      composing.current = true;
    },
    onCompositionEnd: (event) => {
      if (!composing.current) return;
      composing.current = false;
      commit(event.currentTarget);
    },
    onInput: (event) => {
      if (document.activeElement !== event.currentTarget || composing.current) return;
      commit(event.currentTarget);
    },
    onKeyDown: (event) => {
      if (
        composing.current ||
        event.nativeEvent.isComposing ||
        ["Process", "Dead", "Unidentified"].includes(event.key)
      )
        return;
      // Printable text, paste and IME commits use input events. Forward control
      // keys without applying them to the disposable local textarea as well.
      if (event.key.length === 1 || event.key.length > 64) return;
      const code = event.code || event.key;
      if (code.length > 64) return;
      event.preventDefault();
      if (event.key !== "Escape") event.stopPropagation();
      pressed.current.set(code, event.key);
      send({ kind: "key", action: "down", key: event.key, code });
      // Escape leaves the preview so keyboard-only users can reach Studio again.
      if (event.key === "Escape") event.currentTarget.blur();
    },
    onKeyUp: (event) => {
      const code = event.code || event.key;
      const key = pressed.current.get(code);
      if (!key) return;
      event.preventDefault();
      event.stopPropagation();
      pressed.current.delete(code);
      send({ kind: "key", action: "up", key, code });
    },
  });
}
