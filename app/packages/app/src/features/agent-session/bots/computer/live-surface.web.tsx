import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { liveKeyName, pressKey, sendText } from "./live-input";
import { PhoneKeys } from "./live-keys";
import { pointToPage } from "./live-browser-model";
import type { LiveSurfaceProps } from "./live-surface";

/** A finger that travels this far is scrolling, not tapping. */
const TAP_SLOP = 8;
const LINE_HEIGHT = 16;

/**
 * The picture of the Bot's tab, used like a browser: the mouse and the wheel act on the page, and
 * an unseen field takes the keyboard so shortcuts, paste, composing input and a phone's keyboard
 * all work with nothing extra on screen.
 */
export function LiveSurface({ frame, send, children }: LiveSurfaceProps) {
  const { t } = useTranslation();
  const boxRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const latest = useRef({ frame, send });
  latest.current = { frame, send };
  const [touch, setTouch] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    const field = fieldRef.current;
    if (!box || !field) return;
    const emit: LiveSurfaceProps["send"] = (event) => latest.current.send(event);
    const focus = () => field.focus({ preventScroll: true });
    // Page coordinates under the pointer; a drag that leaves the picture stays on its edge.
    const locate = (event: PointerEvent | WheelEvent, clamp = false) => {
      const size = latest.current.frame;
      if (!size) return null;
      const rect = box.getBoundingClientRect();
      const scale = Math.min(rect.width / size.width, rect.height / size.height);
      const within = (value: number, span: number, shown: number) => {
        const margin = (span - shown) / 2;
        return clamp ? Math.max(margin, Math.min(margin + shown, value)) : value;
      };
      return pointToPage({
        x: within(event.clientX - rect.left, rect.width, size.width * scale),
        y: within(event.clientY - rect.top, rect.height, size.height * scale),
        viewWidth: rect.width,
        viewHeight: rect.height,
        pageWidth: size.width,
        pageHeight: size.height,
      });
    };
    const pageScale = () => {
      const size = latest.current.frame;
      const rect = box.getBoundingClientRect();
      return size ? Math.max(size.width / rect.width, size.height / rect.height) : 1;
    };
    const buttonOf = (event: PointerEvent) =>
      (["left", "middle", "right"] as const)[event.button] ?? "left";
    let held: "left" | "middle" | "right" | null = null;
    let finger: { x: number; y: number; scrolled: boolean } | null = null;

    const down = (event: PointerEvent) => {
      event.preventDefault();
      box.setPointerCapture?.(event.pointerId);
      if (event.pointerType === "touch") {
        setTouch(true);
        finger = { x: event.clientX, y: event.clientY, scrolled: false };
        return;
      }
      focus();
      const point = locate(event);
      if (!point) return;
      held = buttonOf(event);
      emit({ type: "mouse", action: "down", button: held, ...point });
    };
    const move = (event: PointerEvent) => {
      if (finger) {
        const deltaX = finger.x - event.clientX;
        const deltaY = finger.y - event.clientY;
        if (!finger.scrolled && Math.hypot(deltaX, deltaY) < TAP_SLOP) return;
        const point = locate(event, true);
        finger = { x: event.clientX, y: event.clientY, scrolled: true };
        const scale = pageScale();
        if (point)
          emit({ type: "wheel", ...point, deltaX: deltaX * scale, deltaY: deltaY * scale });
        return;
      }
      const point = locate(event, held !== null);
      if (point) emit({ type: "mouse", action: "move", ...point });
    };
    const up = (event: PointerEvent) => {
      if (finger) {
        const tapped = !finger.scrolled;
        finger = null;
        const point = tapped ? locate(event) : null;
        if (!point) return;
        // Focusing inside the tap is what lets a phone show its keyboard.
        focus();
        emit({ type: "mouse", action: "down", button: "left", ...point });
        emit({ type: "mouse", action: "up", button: "left", ...point });
        return;
      }
      if (!held) return;
      const point = locate(event, true);
      if (point) emit({ type: "mouse", action: "up", button: held, ...point });
      held = null;
    };
    const wheel = (event: WheelEvent) => {
      const point = locate(event);
      if (!point) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? LINE_HEIGHT : 1;
      emit({ type: "wheel", ...point, deltaX: event.deltaX * unit, deltaY: event.deltaY * unit });
    };
    const menu = (event: Event) => event.preventDefault();

    // Physical key -> the name it was pressed under, so its release matches.
    const keys = new Map<string, string>();
    const release = () => {
      for (const [code, key] of keys) emit({ type: "key", action: "up", key, code });
      keys.clear();
      setFocused(false);
    };
    const keydown = (event: KeyboardEvent) => {
      // Composing input, dead keys and phone keyboards arrive as text instead.
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key.length === 1 && event.getModifierState("AltGraph")) return;
      // Left to this device, so that its own clipboard is what gets pasted.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") return;
      const key = liveKeyName(event.key);
      if (!key) return;
      event.preventDefault();
      event.stopPropagation();
      const code = event.code || key;
      keys.set(code, keys.get(code) ?? key);
      emit({ type: "key", action: "down", key, code });
    };
    const keyup = (event: KeyboardEvent) => {
      const code = event.code || liveKeyName(event.key) || "";
      const key = keys.get(code);
      if (!key) return;
      event.preventDefault();
      event.stopPropagation();
      keys.delete(code);
      emit({ type: "key", action: "up", key, code });
    };
    const flush = () => {
      const text = field.value;
      field.value = "";
      if (text) sendText(emit, text);
    };
    const input = (event: Event) => {
      if (!(event as InputEvent).isComposing) flush();
    };
    // A phone keyboard reports these as edits, with no key to forward.
    const beforeInput = (event: Event) => {
      const type = (event as InputEvent).inputType;
      let key: string | null = null;
      if (type === "deleteContentBackward") key = "Backspace";
      else if (type === "deleteContentForward") key = "Delete";
      else if (type === "insertLineBreak") key = "Enter";
      if (!key || (event as InputEvent).isComposing) return;
      event.preventDefault();
      pressKey(emit, key);
    };
    const gained = () => setFocused(true);

    box.addEventListener("pointerdown", down);
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up);
    box.addEventListener("pointercancel", up);
    box.addEventListener("wheel", wheel, { passive: false });
    box.addEventListener("contextmenu", menu);
    field.addEventListener("keydown", keydown);
    field.addEventListener("keyup", keyup);
    field.addEventListener("beforeinput", beforeInput);
    field.addEventListener("input", input);
    field.addEventListener("compositionend", flush);
    field.addEventListener("focus", gained);
    field.addEventListener("blur", release);
    // Taking control puts the keyboard on the page.
    focus();
    return () => {
      release();
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerup", up);
      box.removeEventListener("pointercancel", up);
      box.removeEventListener("wheel", wheel);
      box.removeEventListener("contextmenu", menu);
      field.removeEventListener("keydown", keydown);
      field.removeEventListener("keyup", keyup);
      field.removeEventListener("beforeinput", beforeInput);
      field.removeEventListener("input", input);
      field.removeEventListener("compositionend", flush);
      field.removeEventListener("focus", gained);
      field.removeEventListener("blur", release);
    };
  }, []);

  const onKey = useCallback((key: string) => pressKey(latest.current.send, key), []);
  return (
    <>
      <div ref={boxRef} style={boxStyle} data-testid="bot-live-surface">
        {children}
        <textarea
          ref={fieldRef}
          aria-label={t("Browser page")}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          style={fieldStyle}
        />
      </div>
      {touch && focused ? <PhoneKeysWeb onKey={onKey} /> : null}
    </>
  );
}

/** Pressing a key must not take focus from the page, which would close the phone keyboard. */
function PhoneKeysWeb({ onKey }: { onKey(key: string): void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    const keep = (event: Event) => event.preventDefault();
    node?.addEventListener("pointerdown", keep);
    node?.addEventListener("mousedown", keep);
    return () => {
      node?.removeEventListener("pointerdown", keep);
      node?.removeEventListener("mousedown", keep);
    };
  }, []);
  return (
    <div ref={ref}>
      <PhoneKeys onKey={onKey} />
    </div>
  );
}

const boxStyle: CSSProperties = {
  position: "relative",
  width: "100%",
  touchAction: "none",
  userSelect: "none",
};
// Present for the keyboard only: unseen, and the pointer goes to the picture.
const fieldStyle: CSSProperties = {
  position: "absolute",
  left: 0,
  bottom: 0,
  width: 1,
  height: 1,
  padding: 0,
  border: 0,
  opacity: 0,
  resize: "none",
  pointerEvents: "none",
  fontSize: 16,
};
