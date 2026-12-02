import {
  nativeFramePoint,
  nativeGestureInputs,
  nativeKeyIntent,
  nativeTextRefusal,
  nativeWheelInput,
  type NativeFrameSize,
  type NativeInputPoint,
  type NativeViewportBox,
} from "./native-input-dispatch";
import type { NativePreviewInput } from "@getpaseo/protocol/native-preview";

/**
 * Desktop mouse and hardware-keyboard input for the native preview frame.
 *
 * This module owns every listener it registers and disposes all of them. It
 * attaches to the viewport element only, so a key press reaches the running app
 * when the frame itself is focused and never when Amble's own input has it.
 */

export type NativeInputRefusal =
  | { reason: "key"; key: string }
  | { reason: "text"; detail: "empty" | "too-long" };

export interface NativeInputTargetOptions {
  element: HTMLElement;
  /**
   * Whether input may reach the running app right now: a control grant, a
   * visible panel, and a window the person can actually see. One predicate, so
   * every dispatch and every refusal is gated by the same live truth.
   */
  canInteract(): boolean;
  /** The running target's pixel grid, or null until the channel reports one. */
  frameSize(): NativeFrameSize | null;
  dispatch(inputs: NativePreviewInput[]): void;
  refuse(refusal: NativeInputRefusal): void;
  /** Injected for deterministic gesture durations in tests. */
  now?(): number;
}

interface ActiveGesture {
  pointerId: number;
  start: NativeInputPoint;
  startedAt: number;
}

const EDITABLE_SELECTOR = "input,textarea,select,[contenteditable]";

function readBox(element: HTMLElement): NativeViewportBox {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

export function attachNativeInputTarget(options: NativeInputTargetOptions): () => void {
  const { element } = options;
  const documentLike = element.ownerDocument;
  const now = options.now ?? (() => Date.now());
  let gesture: ActiveGesture | null = null;
  let composing = false;

  const box = (): NativeViewportBox => readBox(element);
  const pointAt = (clientX: number, clientY: number): NativeInputPoint | null => {
    const size = options.frameSize();
    if (!size) return null;
    return nativeFramePoint(box(), size, clientX, clientY);
  };
  /** A background or hidden window delivers nothing the person can see happen. */
  const visible = (): boolean => documentLike.visibilityState !== "hidden";
  /**
   * The frame owns an event only when it lands inside the frame and is not
   * aimed at a nested editing control, which keeps its own keyboard.
   */
  const frameOwns = (event: Event): boolean => {
    const target = event.target as {
      contains?: (node: unknown) => boolean;
      closest?: (selector: string) => unknown;
    } | null;
    if (!target || typeof target.contains !== "function") return false;
    return typeof target.closest !== "function" || !target.closest(EDITABLE_SELECTOR);
  };
  /**
   * Keys and paste require the frame itself to hold focus. Anything else, a
   * nested field or Amble's own composer, keeps the keyboard to itself.
   */
  const frameHasFocus = (): boolean => documentLike.activeElement === element;
  /** The single gate every dispatch and refusal passes through. */
  const mayInteract = (event: Event, needsFocus: boolean): boolean =>
    options.canInteract() && visible() && frameOwns(event) && (!needsFocus || frameHasFocus());

  const onPointerDown = (event: Event): void => {
    gesture = null;
    if (!mayInteract(event, false)) return;
    const pointer = event as PointerEvent;
    // The contract carries one pointer, and the host driver rejects the rest.
    if (pointer.button !== 0) return;
    if (pointer.isPrimary === false) return;
    const point = pointAt(pointer.clientX, pointer.clientY);
    if (!point) return;
    // Claim the gesture so a drag that leaves the frame still completes, and so
    // the pointer never selects the frame's own text.
    try {
      element.setPointerCapture?.(pointer.pointerId);
    } catch {
      // Capture is an enhancement; the element listeners still deliver the tap.
    }
    event.preventDefault();
    element.focus({ preventScroll: true });
    gesture = { pointerId: pointer.pointerId, start: point, startedAt: now() };
  };

  const onPointerUp = (event: Event): void => {
    const pointer = event as PointerEvent;
    const active = gesture;
    gesture = null;
    if (!active) return;
    try {
      if (element.hasPointerCapture?.(pointer.pointerId))
        element.releasePointerCapture(pointer.pointerId);
    } catch {
      // A capture already released by the browser needs no cleanup.
    }
    if (!mayInteract(event, false)) return;
    if (pointer.pointerId !== active.pointerId) return;
    const point = pointAt(pointer.clientX, pointer.clientY);
    if (!point) return;
    event.preventDefault();
    options.dispatch(nativeGestureInputs(active.start, point, now() - active.startedAt));
  };

  const onPointerCancel = (): void => {
    gesture = null;
  };

  const onWheel = (event: Event): void => {
    if (!mayInteract(event, false)) return;
    const wheel = event as WheelEvent;
    // A pinch gesture belongs to the host window, not the device frame.
    if (wheel.ctrlKey) return;
    const size = options.frameSize();
    if (!size) return;
    const scrolled = nativeWheelInput(box(), size, wheel.deltaX, wheel.deltaY, false);
    if (!scrolled) return;
    // Only a point that is actually on the device becomes a gesture, so the
    // panel still scrolls when the pointer is over the letterbox margin.
    if (!pointAt(wheel.clientX, wheel.clientY)) return;
    event.preventDefault();
    options.dispatch([scrolled.input]);
  };

  const onKeyDown = (event: Event): void => {
    // While an IME composes, the browser's own key events are placeholders and
    // the committed text arrives once at composition end.
    if (composing) return;
    const keyboard = event as KeyboardEvent;
    if (keyboard.isComposing) return;
    if (!mayInteract(event, true)) return;
    const intent = nativeKeyIntent({
      key: keyboard.key,
      altKey: keyboard.altKey,
      ctrlKey: keyboard.ctrlKey,
      metaKey: keyboard.metaKey,
      shiftKey: keyboard.shiftKey,
      isComposing: keyboard.isComposing,
      repeat: keyboard.repeat,
    });
    if (intent.outcome === "ignored") return;
    if (intent.outcome === "unsupported") {
      // Leave the key's own default alone: Tab must still move focus.
      if (!keyboard.repeat) options.refuse({ reason: "key", key: intent.key });
      return;
    }
    if (nativeTextRefusal(intent.text)) return;
    event.preventDefault();
    options.dispatch([{ kind: "text", text: intent.text }]);
  };

  const onCompositionStart = (event: Event): void => {
    if (!mayInteract(event, true)) return;
    composing = true;
    gesture = null;
  };

  const onCompositionEnd = (event: Event): void => {
    if (!composing) return;
    composing = false;
    if (!mayInteract(event, true)) return;
    const composition = event as CompositionEvent;
    const text = composition.data ?? "";
    // A cancelled composition commits nothing, which is not a failure to report.
    if (!text) return;
    const refusal = nativeTextRefusal(text);
    if (refusal) {
      event.preventDefault();
      options.refuse({ reason: "text", detail: refusal });
      return;
    }
    event.preventDefault();
    options.dispatch([{ kind: "text", text }]);
  };

  const onPaste = (event: Event): void => {
    if (!mayInteract(event, true)) return;
    const clipboard = event as ClipboardEvent;
    const text = clipboard.clipboardData?.getData("text/plain") ?? "";
    const refusal = nativeTextRefusal(text);
    if (refusal) {
      event.preventDefault();
      options.refuse({ reason: "text", detail: refusal });
      return;
    }
    event.preventDefault();
    options.dispatch([{ kind: "text", text }]);
  };

  const onVisibilityChange = (): void => {
    // A background window delivers no trustworthy gesture or key press.
    if (!visible()) gesture = null;
  };

  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointerup", onPointerUp);
  element.addEventListener("pointercancel", onPointerCancel);
  element.addEventListener("wheel", onWheel, { passive: false });
  element.addEventListener("keydown", onKeyDown);
  element.addEventListener("compositionstart", onCompositionStart);
  element.addEventListener("compositionend", onCompositionEnd);
  element.addEventListener("paste", onPaste);
  documentLike.addEventListener("visibilitychange", onVisibilityChange);

  return () => {
    gesture = null;
    composing = false;
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("pointerup", onPointerUp);
    element.removeEventListener("pointercancel", onPointerCancel);
    element.removeEventListener("wheel", onWheel);
    element.removeEventListener("keydown", onKeyDown);
    element.removeEventListener("compositionstart", onCompositionStart);
    element.removeEventListener("compositionend", onCompositionEnd);
    element.removeEventListener("paste", onPaste);
    documentLike.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
