import {
  POINTER_RELATIVE_MAX_DELTA,
  type StreamInputEvent,
} from "@getpaseo/protocol/remote-desktop";
import { createWheelStepper } from "../remote-app/wheel-steps";
import { videoSurfaceRect, type PointerInputElement } from "../remote-app/pointer-input";

/**
 * Captured (relative) mouse for the whole-desktop viewer.
 *
 * Built only on the web Pointer Lock API and Pointer Events. While the video holds the lock the
 * browser stops moving a visible cursor and reports raw movement, which is summed here and sent as
 * bounded `pointer-relative` events. Nothing is sent as a position, so the remote pointer moves
 * exactly as far as the local one would have, which is what a game or a 3D tool needs.
 *
 * The single-app viewer integrates the same movement into an absolute point. This module does not:
 * the host moves its own pointer by the delta, and a button change carries no movement.
 *
 * Never trap the person. The lock ends, with the held buttons lifted first, when:
 * - the browser's own exit (Esc) or any other loss of the lock happens,
 * - the release shortcut is pressed (documented on screen and in the options),
 * - the window loses focus or the page is hidden,
 * - the session stops being live control (view only, lease or connection lost),
 * - the option is turned off or the viewer detaches.
 */

/** Ctrl+Alt+Shift+M. The key is matched by physical code, so a layout cannot move it. */
export const CAPTURE_RELEASE_SHORTCUT = {
  label: "Ctrl+Alt+Shift+M",
  code: "KeyM",
} as const;

export function isCaptureReleaseShortcut(event: {
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
  repeat?: boolean;
}): boolean {
  return (
    event.code === CAPTURE_RELEASE_SHORTCUT.code &&
    event.ctrlKey === true &&
    event.altKey === true &&
    event.shiftKey === true &&
    event.metaKey !== true
  );
}

/** At most this often (5 ms is 200 events a second), so a fast mouse never floods the channel. */
export const CAPTURED_MOUSE_MIN_INTERVAL_MS = 5;
/** One flush sends at most this many events. Motion beyond it is a stall's backlog and is dropped. */
const MAX_EVENTS_PER_FLUSH = 4;

/** Host pixels per displayed pixel, from the video's own size and where it is drawn. */
export function remoteScale(
  element: PointerInputElement,
  fit: "contain" | "cover" = "contain",
): { x: number; y: number } {
  const image = videoSurfaceRect(element, fit);
  if (!element.videoWidth || !element.videoHeight || !(image.width > 0) || !(image.height > 0))
    return { x: 1, y: 1 };
  return { x: element.videoWidth / image.width, y: element.videoHeight / image.height };
}

/**
 * Scales raw movement into whole host pixels and keeps the fraction, so slow, small movement is
 * delayed rather than lost.
 */
export function scaleMovement(
  movement: number,
  scale: number,
  carry: number,
): { whole: number; carry: number } {
  if (!Number.isFinite(movement) || !Number.isFinite(scale) || scale <= 0)
    return { whole: 0, carry };
  const value = movement * scale + carry;
  const whole = Math.trunc(value);
  return { whole, carry: value - whole };
}

type RelativeMove = StreamInputEvent & { kind: "pointer-relative" };

/** Splits a total into wire-sized moves. What is beyond the per-flush bound is dropped. */
export function splitMovement(dx: number, dy: number): RelativeMove[] {
  const events: RelativeMove[] = [];
  let x = Math.trunc(dx);
  let y = Math.trunc(dy);
  while ((x !== 0 || y !== 0) && events.length < MAX_EVENTS_PER_FLUSH) {
    const stepX = Math.max(-POINTER_RELATIVE_MAX_DELTA, Math.min(POINTER_RELATIVE_MAX_DELTA, x));
    const stepY = Math.max(-POINTER_RELATIVE_MAX_DELTA, Math.min(POINTER_RELATIVE_MAX_DELTA, y));
    events.push({ kind: "pointer-relative", dx: stepX, dy: stepY });
    x -= stepX;
    y -= stepY;
  }
  return events;
}

export type CaptureReleaseReason =
  | "user"
  | "browser"
  | "shortcut"
  | "blur"
  | "hidden"
  | "inactive"
  | "disabled"
  | "detached"
  | "error";

export interface CapturedMouseState {
  /** Waiting for the person to click the screen. */
  armed: boolean;
  captured: boolean;
  /** Why the last capture ended, until the next one starts. */
  releasedBy?: CaptureReleaseReason;
}

interface Listenable {
  addEventListener(type: string, listener: (event: never) => void, options?: unknown): void;
  removeEventListener(type: string, listener: (event: never) => void, options?: unknown): void;
}

export interface LockableElement extends Listenable {
  requestPointerLock(options?: { unadjustedMovement?: boolean }): Promise<void> | void;
}

export interface LockDocument extends Listenable {
  pointerLockElement: unknown;
  hidden: boolean;
  exitPointerLock(): void;
}

export interface CapturedMouseOptions {
  element: LockableElement;
  send(event: StreamInputEvent): void;
  /** True only while the session is live control. Checked on every event and on a timer. */
  active(): boolean;
  /** Host pixels per displayed pixel on each axis, from the rendered video. */
  scale(): { x: number; y: number };
  onChange?(state: CapturedMouseState): void;
  document?: LockDocument;
  window?: Listenable;
  now?(): number;
  requestFrame?(run: () => void): unknown;
  cancelFrame?(handle: unknown): void;
  setInterval?(run: () => void, ms: number): unknown;
  clearInterval?(handle: unknown): void;
}

interface PointerLike {
  pointerType?: string;
  button: number;
  movementX?: number;
  movementY?: number;
  preventDefault?(): void;
  stopImmediatePropagation?(): void;
}

const BUTTONS = ["left", "middle", "right"] as const;
type Button = (typeof BUTTONS)[number];
const buttonOf = (index: number): Button | null =>
  index === 0 ? "left" : index === 1 ? "middle" : index === 2 ? "right" : null;

export function attachCapturedMouse(options: CapturedMouseOptions) {
  const doc = options.document ?? (globalThis.document as unknown as LockDocument);
  const win = options.window ?? (globalThis.window as unknown as Listenable);
  const { element } = options;
  const now = options.now ?? (() => performance.now());
  const requestFrame =
    options.requestFrame ??
    ((run: () => void) =>
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(run)
        : setTimeout(run, CAPTURED_MOUSE_MIN_INTERVAL_MS));
  const cancelFrame =
    options.cancelFrame ??
    ((handle: unknown) => {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle as number);
      else clearTimeout(handle as ReturnType<typeof setTimeout>);
    });
  const startTimer = options.setInterval ?? ((run, ms) => setInterval(run, ms));
  const stopTimer =
    options.clearInterval ?? ((handle) => clearInterval(handle as ReturnType<typeof setInterval>));

  let enabled = false;
  let captured = false;
  let requesting = false;
  let disposed = false;
  let releasedBy: CaptureReleaseReason | undefined;
  /** The click that asked for the lock is not a click on the remote screen. */
  let swallowUp = false;
  let movementX = 0;
  let movementY = 0;
  let carryX = 0;
  let carryY = 0;
  let lastSentAt = -Infinity;
  let frame: unknown = null;
  let watchdog: unknown = null;
  const pressed = new Set<Button>();
  let stepper = createWheelStepper();

  const emit = () =>
    options.onChange?.({
      armed: enabled && !captured,
      captured,
      ...(releasedBy !== undefined ? { releasedBy } : {}),
    });
  const mayCapture = () => enabled && !disposed && !doc.hidden && options.active();

  const send = (event: StreamInputEvent) => {
    try {
      options.send(event);
    } catch {
      /* A failing route must never leave the lock held. */
    }
  };

  const drop = () => {
    movementX = 0;
    movementY = 0;
    carryX = 0;
    carryY = 0;
    if (frame !== null) cancelFrame(frame);
    frame = null;
  };
  const flush = (force: boolean) => {
    if (frame !== null) cancelFrame(frame);
    frame = null;
    if (movementX === 0 && movementY === 0) return;
    const at = now();
    if (!force && at - lastSentAt < CAPTURED_MOUSE_MIN_INTERVAL_MS) {
      frame = requestFrame(() => flush(false));
      return;
    }
    const scale = options.scale();
    const x = scaleMovement(movementX, scale.x, carryX);
    const y = scaleMovement(movementY, scale.y, carryY);
    movementX = 0;
    movementY = 0;
    carryX = x.carry;
    carryY = y.carry;
    lastSentAt = at;
    for (const event of splitMovement(x.whole, y.whole)) send(event);
  };

  const release = (reason: CaptureReleaseReason) => {
    const wasLocked = captured || requesting;
    if (!wasLocked) return;
    // What the person already moved still counts; then everything held is lifted.
    if (captured) flush(true);
    drop();
    for (const button of pressed)
      send({ kind: "pointer-relative", dx: 0, dy: 0, button, down: false });
    pressed.clear();
    captured = false;
    requesting = false;
    swallowUp = false;
    releasedBy = reason;
    if (watchdog !== null) stopTimer(watchdog);
    watchdog = null;
    if (doc.pointerLockElement === element) doc.exitPointerLock();
    emit();
  };

  const stop = (event: PointerLike) => {
    event.preventDefault?.();
    event.stopImmediatePropagation?.();
  };

  const request = () => {
    if (captured || requesting || !mayCapture()) return;
    requesting = true;
    const fail = () => {
      if (!requesting) return;
      requesting = false;
      releasedBy = "error";
      emit();
    };
    const retryPlain = () => {
      if (!requesting) return;
      try {
        void Promise.resolve(element.requestPointerLock()).catch(fail);
      } catch {
        fail();
      }
    };
    try {
      // Raw movement without the OS acceleration curve where the browser offers it; a browser that
      // refuses the option gets the ordinary lock.
      void Promise.resolve(element.requestPointerLock({ unadjustedMovement: true })).catch(
        retryPlain,
      );
    } catch {
      retryPlain();
    }
  };

  const onLockChange = () => {
    const mine = doc.pointerLockElement === element;
    if (mine && !captured) {
      requesting = false;
      if (!mayCapture()) {
        doc.exitPointerLock();
        return;
      }
      captured = true;
      releasedBy = undefined;
      stepper = createWheelStepper();
      watchdog = startTimer(() => {
        if (captured && !mayCapture()) release(doc.hidden ? "hidden" : "inactive");
      }, 250);
      emit();
    } else if (!mine && captured) {
      // Esc, or the browser taking the lock back.
      release("browser");
    } else if (!mine && requesting) {
      requesting = false;
    }
  };
  const onLockError = () => {
    if (!requesting) return;
    requesting = false;
    releasedBy = "error";
    emit();
  };

  const onPointerDown = (raw: unknown) => {
    const event = raw as PointerLike;
    if (event.pointerType !== undefined && event.pointerType !== "mouse") return;
    if (!captured) {
      // The click that arms the capture takes the lock and goes no further.
      if (enabled && event.button === 0 && !requesting) {
        stop(event);
        swallowUp = true;
        request();
      }
      return;
    }
    stop(event);
    if (!mayCapture()) {
      release(doc.hidden ? "hidden" : "inactive");
      return;
    }
    const button = buttonOf(event.button);
    if (!button) return;
    flush(true);
    pressed.add(button);
    send({ kind: "pointer-relative", dx: 0, dy: 0, button, down: true });
  };
  const onPointerUp = (raw: unknown) => {
    const event = raw as PointerLike;
    if (event.pointerType !== undefined && event.pointerType !== "mouse") return;
    if (!captured) {
      if (swallowUp && event.button === 0) {
        swallowUp = false;
        stop(event);
      }
      return;
    }
    stop(event);
    const button = buttonOf(event.button);
    if (!button || !pressed.has(button)) return;
    flush(true);
    pressed.delete(button);
    send({ kind: "pointer-relative", dx: 0, dy: 0, button, down: false });
  };
  const onPointerMove = (raw: unknown) => {
    if (!captured) return;
    const event = raw as PointerLike;
    if (event.pointerType !== undefined && event.pointerType !== "mouse") return;
    stop(event);
    if (!mayCapture()) {
      release(doc.hidden ? "hidden" : "inactive");
      return;
    }
    const dx = event.movementX ?? 0;
    const dy = event.movementY ?? 0;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    movementX += dx;
    movementY += dy;
    if (frame === null) frame = requestFrame(() => flush(false));
  };
  const onWheel = (raw: unknown) => {
    if (!captured) return;
    const event = raw as PointerLike & { deltaX?: number; deltaY?: number; deltaMode?: number };
    stop(event);
    if (!mayCapture()) return;
    flush(true);
    const step = stepper(event.deltaX ?? 0, event.deltaY ?? 0, event.deltaMode ?? 0);
    if (step.dx !== 0 || step.dy !== 0) send({ kind: "scroll", dx: step.dx, dy: step.dy });
  };
  /** The menu, back, forward and middle-click defaults have no place in a captured session. */
  const onSuppressed = (raw: unknown) => {
    if (captured) stop(raw as PointerLike);
  };
  const onKeyDown = (raw: unknown) => {
    if (!captured) return;
    const event = raw as PointerLike & Parameters<typeof isCaptureReleaseShortcut>[0];
    if (!isCaptureReleaseShortcut(event)) return;
    stop(event);
    release("shortcut");
  };
  const onBlur = () => release("blur");
  const onVisibility = () => {
    if (doc.hidden) release("hidden");
  };

  const elementEvents: Array<[string, (event: never) => void, unknown]> = [
    ["pointerdown", onPointerDown, true],
    ["pointerup", onPointerUp, true],
    ["pointermove", onPointerMove, true],
    ["wheel", onWheel, { capture: true, passive: false }],
    ["mousedown", onSuppressed, true],
    ["mouseup", onSuppressed, true],
    ["click", onSuppressed, true],
    ["auxclick", onSuppressed, true],
    ["contextmenu", onSuppressed, true],
  ];
  for (const [type, listener, listenerOptions] of elementEvents)
    element.addEventListener(type, listener, listenerOptions);
  doc.addEventListener("pointerlockchange", onLockChange);
  doc.addEventListener("pointerlockerror", onLockError);
  doc.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("visibilitychange", onVisibility);
  win.addEventListener("blur", onBlur);

  return {
    /** Turns the option on or off. Off ends any capture at once. */
    setEnabled(next: boolean) {
      if (disposed || next === enabled) return;
      enabled = next;
      if (!enabled) release("disabled");
      else releasedBy = undefined;
      emit();
    },
    isCaptured: () => captured,
    /** Ends a capture now, for example when the viewer leaves full screen. */
    release: (reason: CaptureReleaseReason = "user") => release(reason),
    detach() {
      if (disposed) return;
      release("detached");
      disposed = true;
      enabled = false;
      for (const [type, listener, listenerOptions] of elementEvents)
        element.removeEventListener(type, listener, listenerOptions);
      doc.removeEventListener("pointerlockchange", onLockChange);
      doc.removeEventListener("pointerlockerror", onLockError);
      doc.removeEventListener("keydown", onKeyDown, true);
      doc.removeEventListener("visibilitychange", onVisibility);
      win.removeEventListener("blur", onBlur);
    },
  };
}
