import {
  nativeFramePoint,
  nativeKeyIntent,
  nativeTextRefusal,
  nativeWheelInput,
  type NativeFrameSize,
  type NativeInputPoint,
  type NativeTextRefusal,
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
  | { reason: "text"; detail: NativeTextRefusal };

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
  /** `release` completes a touch Amble already pressed even if authority was lost. */
  dispatch(inputs: NativePreviewInput[], options?: { release?: boolean }): void;
  refuse(refusal: NativeInputRefusal): void;
  /** Injected for deterministic gesture durations in tests. */
  now?(): number;
}

interface ActiveGesture {
  pointerId: number;
  start: NativeInputPoint;
  last: NativeInputPoint;
  sent: NativeInputPoint;
  lastMoveAt: number;
}

/** Pointer moves are streamed at about 30 Hz; the release carries the exact end point. */
export const NATIVE_POINTER_MOVE_INTERVAL_MS = 33;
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
  const clampedPointAt = (clientX: number, clientY: number): NativeInputPoint | null => {
    const size = options.frameSize();
    if (!size) return null;
    const rect = box();
    if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return null;
    if (rect.width <= 0 || rect.height <= 0) return null;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    const scale = Math.min(rect.width / size.width, rect.height / size.height);
    const displayWidth = size.width * scale;
    const displayHeight = size.height * scale;
    const offsetX = (rect.left ?? 0) + (rect.width - displayWidth) / 2;
    const offsetY = (rect.top ?? 0) + (rect.height - displayHeight) / 2;
    return {
      x: Math.max(0, Math.min(size.width - 1, Math.floor((clientX - offsetX) / scale))),
      y: Math.max(0, Math.min(size.height - 1, Math.floor((clientY - offsetY) / scale))),
    };
  };
  const touch = (action: "down" | "move" | "up", point: NativeInputPoint): NativePreviewInput => ({
    kind: "touch",
    action,
    pointerId: 0,
    ...point,
  });
  /** Complete an already-delivered press even when authority or visibility changed. */
  const release = (active: ActiveGesture, point = active.last): void => {
    const inputs: NativePreviewInput[] = [];
    if (point.x !== active.sent.x || point.y !== active.sent.y) inputs.push(touch("move", point));
    inputs.push(touch("up", point));
    options.dispatch(inputs, { release: true });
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

  const complete = (active: ActiveGesture, point: NativeInputPoint, cleanup: boolean): void => {
    const inputs: NativePreviewInput[] = [];
    if (point.x !== active.sent.x || point.y !== active.sent.y) inputs.push(touch("move", point));
    inputs.push(touch("up", point));
    if (cleanup) release(active, point);
    else options.dispatch(inputs);
  };
  const releaseActive = (): void => {
    const active = gesture;
    gesture = null;
    if (active) release(active);
  };
  const releaseCapture = (pointerId: number): void => {
    try {
      if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
    } catch {
      // A capture already released by the browser needs no cleanup.
    }
  };

  const onPointerDown = (event: Event): void => {
    // A previous press that never received its release must not remain held.
    if (gesture) releaseActive();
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
    const at = now();
    gesture = {
      pointerId: pointer.pointerId,
      start: point,
      last: point,
      sent: point,
      lastMoveAt: at,
    };
    options.dispatch([touch("down", point)]);
  };

  const onPointerMove = (event: Event): void => {
    const active = gesture;
    if (!active) return;
    const pointer = event as PointerEvent;
    if (pointer.pointerId !== active.pointerId) return;
    const point = clampedPointAt(pointer.clientX, pointer.clientY);
    if (!point) return;
    active.last = point;
    if (!mayInteract(event, false) || !visible()) {
      releaseActive();
      return;
    }
    event.preventDefault();
    const at = now();
    if (at - active.lastMoveAt < NATIVE_POINTER_MOVE_INTERVAL_MS) return;
    active.lastMoveAt = at;
    if (point.x === active.sent.x && point.y === active.sent.y) return;
    active.sent = point;
    options.dispatch([touch("move", point)]);
  };

  const onPointerUp = (event: Event): void => {
    const active = gesture;
    if (!active) return;
    const pointer = event as PointerEvent;
    if (pointer.pointerId !== active.pointerId) return;
    gesture = null;
    releaseCapture(pointer.pointerId);
    const point = clampedPointAt(pointer.clientX, pointer.clientY) ?? active.last;
    const allowed = mayInteract(event, false) && visible();
    if (allowed) event.preventDefault();
    complete(active, point, !allowed);
  };

  const onPointerCancel = (event: Event): void => {
    const active = gesture;
    if (!active) return;
    const pointer = event as PointerEvent;
    if (pointer.pointerId !== undefined && pointer.pointerId !== active.pointerId) return;
    gesture = null;
    if (pointer.pointerId !== undefined) releaseCapture(pointer.pointerId);
    release(active);
  };

  const onLostPointerCapture = (event: Event): void => {
    const active = gesture;
    if (!active) return;
    const pointer = event as PointerEvent;
    if (pointer.pointerId !== undefined && pointer.pointerId !== active.pointerId) return;
    gesture = null;
    release(active);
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
      altGraph: keyboard.getModifierState?.("AltGraph") === true,
    });
    if (intent.outcome === "ignored") return;
    if (intent.outcome === "unsupported") {
      // Leave the key's own default alone: Escape and the like keep their meaning here.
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
    if (gesture) releaseActive();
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
    if (!visible()) {
      if (gesture) releaseActive();
      gesture = null;
    }
  };
  const onWindowBlur = (): void => {
    if (gesture) releaseActive();
  };

  const view = documentLike.defaultView;
  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerup", onPointerUp);
  element.addEventListener("pointercancel", onPointerCancel);
  element.addEventListener("lostpointercapture", onLostPointerCapture);
  element.addEventListener("wheel", onWheel, { passive: false });
  element.addEventListener("keydown", onKeyDown);
  element.addEventListener("compositionstart", onCompositionStart);
  element.addEventListener("compositionend", onCompositionEnd);
  element.addEventListener("paste", onPaste);
  documentLike.addEventListener("visibilitychange", onVisibilityChange);
  view?.addEventListener("blur", onWindowBlur);

  return () => {
    releaseActive();
    composing = false;
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("pointermove", onPointerMove);
    element.removeEventListener("pointerup", onPointerUp);
    element.removeEventListener("pointercancel", onPointerCancel);
    element.removeEventListener("lostpointercapture", onLostPointerCapture);
    element.removeEventListener("wheel", onWheel);
    element.removeEventListener("keydown", onKeyDown);
    element.removeEventListener("compositionstart", onCompositionStart);
    element.removeEventListener("compositionend", onCompositionEnd);
    element.removeEventListener("paste", onPaste);
    documentLike.removeEventListener("visibilitychange", onVisibilityChange);
    view?.removeEventListener("blur", onWindowBlur);
  };
}
