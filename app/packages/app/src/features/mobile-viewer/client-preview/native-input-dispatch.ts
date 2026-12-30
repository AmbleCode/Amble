import {
  NATIVE_PREVIEW_MAX_TEXT_BYTES,
  NATIVE_PREVIEW_MAX_TEXT_CHARACTERS,
  nativePreviewTextTooLarge,
  type NativePreviewInput,
} from "@getpaseo/protocol/native-preview";

/**
 * Browser-to-target mapping for native preview input.
 *
 * The host contract has exactly four operations: a single-pointer touch, a
 * swipe, bounded text and orientation. There is no key operation, so this
 * module never invents one. Printable characters become bounded text; every
 * other key is either ignored (a chord component) or refused with the key name
 * so the viewer can explain the limit instead of silently dropping it.
 *
 * Pure functions only, so the mapping is testable without a DOM.
 */

/** The target's own pixel grid. Every emitted point is inside it. */
export interface NativeFrameSize {
  width: number;
  height: number;
}

/** The viewport element's CSS box, which letterboxes the frame inside it. */
export interface NativeViewportBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface NativeInputPoint {
  x: number;
  y: number;
}

/** Matches the target-scoped slop the host applies before calling a touch a tap. */
export const NATIVE_TAP_SLOP_PX = 8;
export const NATIVE_MAX_GESTURE_MS = 30_000;
/** A still press held this long is a long press, not a tap. */
export const NATIVE_LONG_PRESS_MS = 500;
export const NATIVE_MAX_TEXT = NATIVE_PREVIEW_MAX_TEXT_CHARACTERS;
export const NATIVE_MAX_TEXT_BYTES = NATIVE_PREVIEW_MAX_TEXT_BYTES;
/** A wheel notch smaller than this is a stray trackpad pixel, not a scroll. */
const NATIVE_MIN_WHEEL_DELTA = 24;
/** How much of the frame one wheel notch travels. */
const NATIVE_WHEEL_FRACTION = 0.25;
const NATIVE_WHEEL_DURATION_MS = 120;

const VALID_FRAME = /^[1-9][0-9]{0,3}$/u;
const MAX_FRAME_EDGE = 7680;

/**
 * Modifier keys are chord components rather than a key press the target should
 * see. Treating them as unsupported input would report a problem for the
 * ordinary act of holding Shift.
 */
const IGNORED_KEYS = new Set([
  "Shift",
  "Control",
  "Alt",
  "AltGraph",
  "Meta",
  "OS",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "Fn",
  "FnLock",
  "Hyper",
  "Super",
  "Symbol",
  "SymbolLock",
  "Dead",
  "Unidentified",
]);

export interface NativeKeyEventLike {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  isComposing: boolean;
  repeat?: boolean;
  /** AltGr, which many layouts use for symbols; Windows also reports it as Control and Alt. */
  altGraph?: boolean;
}

export type NativeKeyIntent =
  | { outcome: "text"; text: string }
  | { outcome: "unsupported"; key: string }
  | { outcome: "ignored" };

export type NativeTextRefusal = "empty" | "too-long" | "invalid";

function validFrame(frame: NativeFrameSize): boolean {
  return (
    VALID_FRAME.test(String(frame.width)) &&
    VALID_FRAME.test(String(frame.height)) &&
    frame.width <= MAX_FRAME_EDGE &&
    frame.height <= MAX_FRAME_EDGE
  );
}

/**
 * Map a viewport client point onto the target's pixels.
 *
 * The frame is letterboxed inside the viewport, so points in the margin belong
 * to the panel, not the device. This mirrors the responder path exactly so a
 * mouse and a finger agree on which pixel they touched.
 */
export function nativeFramePoint(
  box: NativeViewportBox,
  frame: NativeFrameSize,
  clientX: number,
  clientY: number,
): NativeInputPoint | null {
  if (!validFrame(frame)) return null;
  if (!Number.isFinite(box.width) || !Number.isFinite(box.height)) return null;
  if (box.width <= 0 || box.height <= 0) return null;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  const scale = Math.min(box.width / frame.width, box.height / frame.height);
  const displayWidth = frame.width * scale;
  const displayHeight = frame.height * scale;
  const offsetX = (box.left ?? 0) + (box.width - displayWidth) / 2;
  const offsetY = (box.top ?? 0) + (box.height - displayHeight) / 2;
  const localX = clientX - offsetX;
  const localY = clientY - offsetY;
  if (localX < 0 || localY < 0 || localX >= displayWidth || localY >= displayHeight) return null;
  return {
    x: Math.max(0, Math.min(frame.width - 1, Math.floor(localX / scale))),
    y: Math.max(0, Math.min(frame.height - 1, Math.floor(localY / scale))),
  };
}

/** The exact contract shapes this module can produce, narrowed for callers. */
export type NativeSwipeInput = Extract<NativePreviewInput, { kind: "swipe" }>;

export function nativeTapInputs(
  down: NativeInputPoint,
  up: NativeInputPoint = down,
): NativePreviewInput[] {
  return [
    { kind: "touch", action: "down", pointerId: 0, x: down.x, y: down.y },
    { kind: "touch", action: "up", pointerId: 0, x: up.x, y: up.y },
  ];
}

export function nativeSwipeInput(
  from: NativeInputPoint,
  to: NativeInputPoint,
  durationMs: number,
): NativeSwipeInput {
  return {
    kind: "swipe",
    x1: from.x,
    y1: from.y,
    x2: to.x,
    y2: to.y,
    durationMs: Math.min(
      NATIVE_MAX_GESTURE_MS,
      Math.max(1, Math.round(Number.isFinite(durationMs) ? durationMs : 1)),
    ),
  };
}

export function nativeDragDistance(from: NativeInputPoint, to: NativeInputPoint): number {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

/**
 * A completed drag is a tap only while it stayed inside the target's own slop.
 * A still press held long enough travels as a swipe that goes nowhere, which the
 * host performs as a press and hold; a touch pair carries no duration.
 * The host re-checks the same threshold, so agreeing here keeps the viewer from
 * labelling a real drag as a tap. The press and release keep their own
 * coordinates because the host takes the tap's position from the release.
 */
export function nativeGestureInputs(
  start: NativeInputPoint,
  end: NativeInputPoint,
  durationMs: number,
): NativePreviewInput[] {
  if (nativeDragDistance(start, end) < NATIVE_TAP_SLOP_PX) {
    if (durationMs >= NATIVE_LONG_PRESS_MS) return [nativeSwipeInput(start, start, durationMs)];
    return nativeTapInputs(start, end);
  }
  return [nativeSwipeInput(start, end, durationMs)];
}

/**
 * Turn one wheel notch into a scroll gesture on the device.
 *
 * Only the dominant axis becomes a gesture, matching how a real scroll works,
 * and a pinch-zoom gesture (ctrl held) is left to the host window.
 */
export function nativeWheelInput(
  box: NativeViewportBox,
  frame: NativeFrameSize,
  deltaX: number,
  deltaY: number,
  ctrlKey: boolean,
): { input: NativePreviewInput; point: NativeInputPoint } | null {
  if (ctrlKey) return null;
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return null;
  const vertical = Math.abs(deltaY) >= Math.abs(deltaX);
  const delta = vertical ? deltaY : deltaX;
  if (Math.abs(delta) < NATIVE_MIN_WHEEL_DELTA) return null;
  if (!validFrame(frame) || box.width <= 0 || box.height <= 0) return null;
  const centerX = box.left + box.width / 2;
  const centerY = box.top + box.height / 2;
  // A fraction of the picture as displayed: the endpoints below are client coordinates.
  const scale = Math.min(box.width / frame.width, box.height / frame.height);
  const travelled = frame[vertical ? "height" : "width"] * scale * NATIVE_WHEEL_FRACTION;
  const near: NativeInputPoint = vertical
    ? { x: centerX, y: centerY - travelled / 2 }
    : { x: centerX - travelled / 2, y: centerY };
  const far: NativeInputPoint = vertical
    ? { x: centerX, y: centerY + travelled / 2 }
    : { x: centerX + travelled / 2, y: centerY };
  // Scrolling down moves content up, which is a finger dragged downward.
  const [origin, destination] = delta > 0 ? [near, far] : [far, near];
  const start = nativeFramePoint(box, frame, origin.x, origin.y);
  const end = nativeFramePoint(box, frame, destination.x, destination.y);
  if (!start || !end) return null;
  if (nativeDragDistance(start, end) < NATIVE_TAP_SLOP_PX) return null;
  return { input: nativeSwipeInput(start, end, NATIVE_WHEEL_DURATION_MS), point: start };
}

/** Editing keys travel as the text each platform's keyboard driver reads as that key. */
const CONTROL_KEY_TEXT: Readonly<Record<string, string>> = {
  Enter: "\n",
  Backspace: "\b",
  ArrowUp: "\uF700",
  ArrowDown: "\uF701",
  ArrowLeft: "\uF702",
  ArrowRight: "\uF703",
};

const TAB: NativeKeyIntent = { outcome: "text", text: "\t" };

/**
 * Decide what a hardware key means for the running app.
 *
 * Printable characters, editing keys and bounded paste text reach a native app
 * through this contract. Modifiers, chords and browser shortcuts are ignored so
 * the viewer never steals Amble's own commands, and named keys are refused by
 * name because the host cannot deliver them.
 */
export function nativeKeyIntent(event: NativeKeyEventLike): NativeKeyIntent {
  if (typeof event.key !== "string" || event.key.length === 0) return { outcome: "ignored" };
  // An IME owns composition; the committed text arrives as its own event.
  if (event.isComposing) return { outcome: "ignored" };
  if (event.altGraph && event.key.length === 1) return { outcome: "text", text: event.key };
  if (event.ctrlKey || event.metaKey) return { outcome: "ignored" };
  if (event.altKey) return { outcome: "ignored" };
  if (IGNORED_KEYS.has(event.key)) return { outcome: "ignored" };
  if (event.key.length === 1) return { outcome: "text", text: event.key };
  // Tab belongs to the app; Shift+Tab is left to move focus out of the preview.
  if (event.key === "Tab") return event.shiftKey ? { outcome: "ignored" } : TAB;
  const control = Object.hasOwn(CONTROL_KEY_TEXT, event.key) ? CONTROL_KEY_TEXT[event.key] : null;
  if (control) return { outcome: "text", text: control };
  return { outcome: "unsupported", key: event.key };
}

/**
 * Reject text the host would refuse, so the viewer can explain before dispatch.
 * The byte ceiling keeps multi-byte Unicode within the native-input envelope
 * even when the UTF-16 unit ceiling alone would admit it.
 */
export function nativeTextRefusal(text: string): NativeTextRefusal | null {
  if (typeof text !== "string" || text.length === 0) return "empty";
  if (/\p{Cs}/u.test(text)) return "invalid";
  if (nativePreviewTextTooLarge(text)) return "too-long";
  return null;
}
