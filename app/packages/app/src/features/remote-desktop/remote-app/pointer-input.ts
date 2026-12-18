import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import {
  createTrackpadPointer,
  type DesktopPointerMode,
  type TrackpadContact,
} from "./pointer-mode";
import { createWheelStepper } from "./wheel-steps";

/**
 * Web pointer input for the remote-app viewer.
 *
 * The host advertises `pointerSpace: "normalized"` when it can map normalized
 * coordinates into the captured window's client rectangle. This module turns
 * DOM pointer and wheel events on the rendered video into the bounded wire
 * events; absolute screen coordinates are never guessed viewer-side.
 *
 * Two behaviours keep a browser surface usable over a lossy link without
 * changing what a host or peer receives:
 *
 * - Pointer moves coalesce. A browser emits far more moves than a remote
 *   desktop can inject, so only the newest move survives a frame and a barrier
 *   (button, key, release, detach) flushes it first. Position stays correct
 *   because every accepted move updates the last known point.
 * - A touch contact is a tap candidate, not an immediate click. The button goes
 *   down only after the candidate settles or the contact travels far enough to
 *   become a deliberate drag, so a second finger can claim a pinch/pan gesture
 *   instead of firing one action into the host. A cancelled contact never
 *   synthesizes a click. Once a multi-touch gesture starts it owns every
 *   contact until all fingers have lifted.
 */

const POINTER_SPACE_MAX = 16384;
/** Contact travel that promotes a tap candidate into a deliberate drag. */
const DEFAULT_DRAG_THRESHOLD_PX = 10;
/** Stationary touch duration before lift that becomes a right-click. */
const TOUCH_LONG_PRESS_MS = 500;
/** A second tap this soon and this close repeats the first tap's point, so the host sees a double click. */
const DOUBLE_TAP_MS = 400;
const DOUBLE_TAP_SLOP_PX = 24;

function eventTime(event: { timeStamp?: number }): number {
  return typeof event.timeStamp === "number" &&
    Number.isFinite(event.timeStamp) &&
    event.timeStamp > 0
    ? event.timeStamp
    : Date.now();
}

/** Back and forward side buttons have no wire button; they must not arrive as a left click. */
function isSideButton(event: PointerEvent): boolean {
  return event.pointerType !== "touch" && (event.button === 3 || event.button === 4);
}

export interface PointerSurfaceRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

type PointerEvent_ = StreamInputEvent & { kind: "pointer" };

/** 0..16384 fractions of the rendered surface; null when it has no area. */
export function normalizePointerPosition(
  rect: PointerSurfaceRect,
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = Math.round(((clientX - rect.left) / rect.width) * POINTER_SPACE_MAX);
  const y = Math.round(((clientY - rect.top) / rect.height) * POINTER_SPACE_MAX);
  return {
    x: Math.min(POINTER_SPACE_MAX, Math.max(0, x)),
    y: Math.min(POINTER_SPACE_MAX, Math.max(0, y)),
  };
}

function pointerButton(button: number): "left" | "middle" | "right" {
  if (button === 1) return "middle";
  if (button === 2) return "right";
  return "left";
}

function relativePointerPosition(
  image: PointerSurfaceRect,
  event: PointerEvent,
  previous: { x: number; y: number } | null,
) {
  if (!(image.width > 0 && image.height > 0)) return null;
  const coordinate = (origin: number, movement: number, dimension: number) =>
    Math.round(
      Math.min(POINTER_SPACE_MAX, Math.max(0, origin + (movement / dimension) * POINTER_SPACE_MAX)),
    );
  return {
    x: coordinate(previous?.x ?? POINTER_SPACE_MAX / 2, event.movementX, image.width),
    y: coordinate(previous?.y ?? POINTER_SPACE_MAX / 2, event.movementY, image.height),
  };
}

/**
 * Horizontal and vertical wheel input stay independent and equally bounded.
 * A surface passes its own stepper so small deltas accumulate across events.
 */
export function toWheelInput(
  deltaY: number,
  deltaX = 0,
  deltaMode = 0,
  stepper = createWheelStepper(),
): StreamInputEvent & { kind: "scroll" } {
  return { kind: "scroll", ...stepper(deltaX, deltaY, deltaMode) };
}

export interface PointerInputElement {
  videoWidth?: number;
  videoHeight?: number;
  focus?(): void;
  setPointerCapture?(id: number): void;
  releasePointerCapture?(id: number): void;
  getBoundingClientRect(): PointerSurfaceRect;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: EventListenerOptions | boolean,
  ): void;
}

/** Map the displayed image, including cover cropping, into source coordinates. */
export function videoSurfaceRect(
  element: PointerInputElement,
  fit: "contain" | "cover" = "contain",
): PointerSurfaceRect {
  const rect = element.getBoundingClientRect();
  if (!element.videoWidth || !element.videoHeight) return rect;
  const scale = (fit === "cover" ? Math.max : Math.min)(
    rect.width / element.videoWidth,
    rect.height / element.videoHeight,
  );
  const width = element.videoWidth * scale,
    height = element.videoHeight * scale;
  return {
    left: rect.left + (rect.width - width) / 2,
    top: rect.top + (rect.height - height) / 2,
    width,
    height,
  };
}

/**
 * Keeps only the newest pointer move. Anything older than one frame is
 * obsolete: the host injects absolute positions, so an intermediate point is
 * never observable by the person using the surface.
 */
export interface PointerMoveCoalescer {
  /** Holds the newest move, replacing any move not yet sent. */
  offer(event: PointerEvent_): void;
  /** Sends the held move immediately. Barriers must call this first. */
  flush(): void;
  /** Drops the held move without sending it. */
  cancel(): void;
  readonly pending: boolean;
}

export interface PointerInputOptions {
  /**
   * Contact travel that promotes an uncommitted touch contact into a drag.
   * A contact below this is still a tap candidate.
   */
  dragThresholdPx?: number;
  acceptPointer?: (event: PointerEvent) => boolean;
  /** Suppresses browser click/menu/autoscroll handling while full-screen capture is active. */
  captureClicks?: () => boolean;
}

/** Whole-desktop opt-in. Keep saved-app and legacy callers on direct input. */
export function attachDesktopPointerInput(
  element: PointerInputElement | null,
  send: (event: StreamInputEvent) => void,
  getFit: () => "contain" | "cover" = () => "contain",
  canInput: () => boolean = () => true,
  options?: Pick<PointerInputOptions, "captureClicks">,
) {
  let mode: DesktopPointerMode = "direct",
    revision = -1,
    disposed = false;
  let detachDirect = () => {};
  const contacts = new Set<number>(),
    retired = new Set<number>();
  let touchGesture = false;
  const allowed = () =>
    !disposed && canInput() && (typeof document === "undefined" || !document.hidden);
  const { coalescer } = createPointerMoveCoalescer((event) => {
    if (allowed()) send(event);
  });
  const trackpad = createTrackpadPointer(
    (event) => {
      coalescer.flush();
      send(event);
    },
    coalescer.offer,
    coalescer.cancel,
  );
  const bindDirect = () =>
    attachPointerInput(element, send, getFit, () => false, {
      acceptPointer: (event) => mode === "direct" || event.pointerType !== "touch",
      captureClicks: () => allowed() && options?.captureClicks?.() === true,
    });
  const release = () => {
    trackpad.release();
    detachDirect();
    detachDirect = disposed ? () => {} : bindDirect();
    contacts.forEach((id) => retired.add(id));
  };
  // Capture gate also protects the existing direct-input listeners.
  const gate = (event: Event) => {
    const pointer = event as PointerEvent;
    if (!allowed()) {
      event.stopImmediatePropagation();
      release();
    } else if (retired.has(pointer.pointerId) || (touchGesture && pointer.pointerType === "touch"))
      event.stopImmediatePropagation();
    else if (["keydown", "keyup", "wheel"].includes(event.type)) coalescer.flush();
    if (event.type === "pointerup" || event.type === "pointercancel") {
      contacts.delete(pointer.pointerId);
      retired.delete(pointer.pointerId);
    } else if (event.type === "pointerdown") contacts.add(pointer.pointerId);
  };
  const down = (event: Event) => {
    const pointer = event as PointerEvent;
    if (mode !== "trackpad" || pointer.pointerType !== "touch" || !pointer.isPrimary) return;
    trackpad.begin(pointer);
    try {
      element?.setPointerCapture?.(pointer.pointerId);
    } catch {
      /* platform capture unavailable */
    }
  };
  const move = (event: Event) => {
    if (mode === "trackpad") {
      const rect = element!.getBoundingClientRect();
      trackpad.move(event as PointerEvent, rect.width, rect.height);
    }
  };
  const up = (event: Event) => {
    if (mode === "trackpad") trackpad.end(event as PointerEvent, event.type !== "pointerup");
  };
  const multi = (event: Event) => {
    if ((event as TouchEvent).touches.length > 1) {
      touchGesture = true;
      release();
    }
  };
  const endGesture = (event: Event) => {
    if ((event as TouchEvent).touches.length === 0) touchGesture = false;
  };
  const setMode = (next: DesktopPointerMode, nextRevision = revision + 1) => {
    if (
      disposed ||
      (next !== "direct" && next !== "trackpad") ||
      !Number.isSafeInteger(nextRevision) ||
      nextRevision <= revision
    )
      return false;
    revision = nextRevision;
    if (next === mode) return true;
    if (next !== mode) {
      release();
      mode = next;
    }
    detachDirect();
    detachDirect = bindDirect();
    return true;
  };
  const events = [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
    "mousedown",
    "auxclick",
    "contextmenu",
    "wheel",
    "keydown",
    "keyup",
  ];
  events.forEach((name) => element?.addEventListener(name, gate, true));
  element?.addEventListener("pointerdown", down);
  element?.addEventListener("pointermove", move);
  element?.addEventListener("pointerup", up);
  element?.addEventListener("pointercancel", up);
  element?.addEventListener("lostpointercapture", up);
  element?.addEventListener("touchstart", multi);
  element?.addEventListener("touchend", endGesture);
  element?.addEventListener("touchcancel", endGesture);
  element?.addEventListener("blur", release);
  const hidden = () => {
    if (document.hidden) release();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", hidden);
  setMode("direct");
  detachDirect = bindDirect();
  return {
    setMode,
    setSensitivity: (scale: number) => {
      if (!disposed) trackpad.setSensitivity(scale);
    },
    release,
    trackpadContact: (
      phase: "begin" | "move" | "end" | "cancel",
      contact: TrackpadContact,
      width: number,
      height: number,
    ) => {
      if (!allowed() || mode !== "trackpad") {
        trackpad.release();
        return;
      }
      if (phase === "begin") trackpad.begin(contact);
      else if (phase === "move") trackpad.move(contact, width, height);
      else trackpad.end(contact, phase === "cancel");
    },
    click: () => {
      if (!allowed() || mode !== "trackpad") return;
      const contact = { pointerId: -2, clientX: 0, clientY: 0 };
      trackpad.begin(contact);
      trackpad.end(contact);
    },
    scroll: (dx: number, dy: number) => {
      if (!allowed() || mode !== "trackpad" || !Number.isInteger(dx) || !Number.isInteger(dy))
        return;
      coalescer.flush();
      send({
        kind: "scroll",
        dx: Math.max(-4, Math.min(4, dx)),
        dy: Math.max(-4, Math.min(4, dy)),
      });
    },
    rightClick: () => {
      if (allowed() && mode === "trackpad") trackpad.rightClick();
    },
    setDragging: (active: boolean) => {
      if (allowed() && mode === "trackpad") trackpad.setDragging(active);
    },
    detach: () => {
      if (disposed) return;
      disposed = true;
      release();
      events.forEach((name) => element?.removeEventListener(name, gate, true));
      element?.removeEventListener("pointerdown", down);
      element?.removeEventListener("pointermove", move);
      element?.removeEventListener("pointerup", up);
      element?.removeEventListener("pointercancel", up);
      element?.removeEventListener("lostpointercapture", up);
      element?.removeEventListener("touchstart", multi);
      element?.removeEventListener("touchend", endGesture);
      element?.removeEventListener("touchcancel", endGesture);
      element?.removeEventListener("blur", release);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", hidden);
    },
  };
}

export function createPointerMoveCoalescer(send: (event: StreamInputEvent) => void): {
  coalescer: PointerMoveCoalescer;
} {
  let held: PointerEvent_ | null = null;
  let frame: number | ReturnType<typeof setTimeout> | null = null;
  const schedule =
    typeof requestAnimationFrame === "function"
      ? (run: () => void) => {
          frame = requestAnimationFrame(() => {
            frame = null;
            run();
          });
        }
      : (run: () => void) => {
          frame = setTimeout(() => {
            frame = null;
            run();
          }, 16);
        };
  const cancelFrame = () => {
    if (frame === null) return;
    if (typeof frame === "number" && typeof cancelAnimationFrame === "function")
      cancelAnimationFrame(frame);
    else clearTimeout(frame as ReturnType<typeof setTimeout>);
    frame = null;
  };
  const flush = () => {
    cancelFrame();
    const event = held;
    held = null;
    if (event) send(event);
  };
  return {
    coalescer: {
      offer: (event) => {
        held = event;
        if (frame === null) schedule(flush);
      },
      flush,
      cancel: () => {
        cancelFrame();
        held = null;
      },
      get pending() {
        return held !== null;
      },
    },
  };
}

/**
 * Attaches normalized pointer and wheel capture to a rendered surface.
 * Returns the detach function; the caller owns the session lifetime.
 */
export function attachPointerInput(
  element: PointerInputElement | null,
  send: (event: StreamInputEvent) => void,
  getFit: () => "contain" | "cover" = () => "contain",
  isLocked: () => boolean = () => false,
  options: PointerInputOptions = {},
): () => void {
  if (!element) return () => {};
  const dragThresholdPx = options.dragThresholdPx ?? DEFAULT_DRAG_THRESHOLD_PX;
  const shouldCaptureClicks = () => options.captureClicks?.() === true;
  const { coalescer } = createPointerMoveCoalescer(send);
  let pressed = false;
  let activeButton: "left" | "middle" | "right" = "left";
  let lastPosition: { x: number; y: number } | null = null;
  /** A multi-touch gesture owns every contact until all fingers have lifted. */
  let touchGesture = false;
  /** A threshold-promoted touch contact currently holds its button. */
  let touchDragging = false;
  /** A touch contact that has not committed and may still become a tap. */
  let tapOrigin: { clientX: number; clientY: number; startedAt: number } | null = null;
  let lastTap: {
    clientX: number;
    clientY: number;
    at: number;
    position: { x: number; y: number };
  } | null = null;

  const cancelTapCandidate = () => {
    tapOrigin = null;
  };
  const sendTap = (event: PointerEvent, origin: { startedAt: number }) => {
    const previous = lastTap;
    lastTap = null;
    const at = eventTime(event);
    if (at - origin.startedAt >= TOUCH_LONG_PRESS_MS) {
      if (sendPointer(event, true, "right")) sendPointer(event, false, "right");
      return;
    }
    if (
      activeButton === "left" &&
      previous &&
      at - previous.at <= DOUBLE_TAP_MS &&
      Math.hypot(event.clientX - previous.clientX, event.clientY - previous.clientY) <=
        DOUBLE_TAP_SLOP_PX
    ) {
      lastPosition = previous.position;
      for (const down of [true, false])
        send({ kind: "pointer", ...previous.position, down, button: "left", space: "normalized" });
      return;
    }
    if (!sendPointer(event, true, activeButton)) return;
    sendPointer(event, false, activeButton);
    if (activeButton === "left" && lastPosition)
      lastTap = {
        clientX: event.clientX,
        clientY: event.clientY,
        at,
        position: lastPosition,
      };
  };
  const releaseButton = () => {
    cancelTapCandidate();
    lastTap = null;
    coalescer.flush();
    if (!pressed && !touchDragging) return;
    pressed = false;
    touchDragging = false;
    if (lastPosition)
      send({
        kind: "pointer",
        ...lastPosition,
        down: false,
        button: activeButton,
        space: "normalized",
      });
  };
  const sendPointer = (
    event: PointerEvent,
    down: boolean | undefined,
    button = activeButton,
  ): boolean => {
    const visible = element.getBoundingClientRect();
    const image = videoSurfaceRect(element, getFit());
    if (
      !isLocked() &&
      (event.clientX < visible.left ||
        event.clientX > visible.left + visible.width ||
        event.clientY < visible.top ||
        event.clientY > visible.top + visible.height ||
        event.clientX < image.left ||
        event.clientX > image.left + image.width ||
        event.clientY < image.top ||
        event.clientY > image.top + image.height)
    )
      return false;
    const position = isLocked()
      ? relativePointerPosition(image, event, lastPosition)
      : normalizePointerPosition(image, event.clientX, event.clientY);
    if (!position) return false;
    lastPosition = position;
    send({
      kind: "pointer",
      ...position,
      ...(down !== undefined ? { down, button } : {}),
      space: "normalized",
    });
    return true;
  };
  /** Records the newest position without sending; the coalescer decides when. */
  const offerMove = (event: PointerEvent): boolean => {
    const image = videoSurfaceRect(element, getFit());
    if (
      !isLocked() &&
      (event.clientX < image.left ||
        event.clientX > image.left + image.width ||
        event.clientY < image.top ||
        event.clientY > image.top + image.height)
    )
      return false;
    const position = isLocked()
      ? relativePointerPosition(image, event, lastPosition)
      : normalizePointerPosition(image, event.clientX, event.clientY);
    if (!position) return false;
    lastPosition = position;
    // A move carries no `down`/`button`: the host already knows which button the
    // session holds, and the legacy wire shape must not change.
    coalescer.offer({ kind: "pointer", ...position, space: "normalized" });
    return true;
  };
  const isSecondaryTouch = (event: PointerEvent): boolean =>
    event.pointerType === "touch" && (!event.isPrimary || touchGesture);

  const down = (event: Event) => {
    const pointer = event as PointerEvent;
    if (options.acceptPointer && !options.acceptPointer(pointer)) return;
    if (isSecondaryTouch(pointer) || isSideButton(pointer)) return;
    const button = pointerButton(pointer.button);
    if (pointer.pointerType === "touch") {
      // A touch contact may still become a pinch or pan. It commits nothing
      // until a normal lift (a tap) or deliberate travel (a drag), so a second
      // finger can still claim the gesture. No timer may fire a press: a timed
      // commit lands before a slow second finger and clicks a pinch.
      coalescer.flush();
      cancelTapCandidate();
      tapOrigin = {
        clientX: pointer.clientX,
        clientY: pointer.clientY,
        startedAt: eventTime(pointer),
      };
      activeButton = button;
      try {
        element.setPointerCapture?.(pointer.pointerId);
      } catch {
        /* Synthetic pointers have no capture target. */
      }
      return;
    }
    if (shouldCaptureClicks()) event.preventDefault?.();
    coalescer.flush();
    lastTap = null;
    activeButton = button;
    if (!sendPointer(pointer, true)) return;
    pressed = true;
    element.focus?.();
    try {
      element.setPointerCapture?.(pointer.pointerId);
    } catch {
      /* Synthetic pointers have no capture target. */
    }
  };
  /**
   * `cancelled` releases whatever is held and never commits a tap: a cancelled
   * contact was taken away by the platform, so synthesizing a click would fire
   * a remote action nobody completed.
   */
  const up = (event: Event, cancelled = false) => {
    const pointer = event as PointerEvent;
    if (options.acceptPointer && !options.acceptPointer(pointer)) return;
    if (!cancelled && isSideButton(pointer)) return;
    if (pointer.pointerType === "touch") {
      if (touchGesture) {
        cancelTapCandidate();
        lastTap = null;
        releaseCapture(pointer);
        return;
      }
      if (tapOrigin !== null) {
        // An uncommitted contact: a normal lift inside the travel threshold is
        // one balanced click; a stationary long-press becomes a right-click.
        const origin = tapOrigin;
        cancelTapCandidate();
        if (!cancelled) sendTap(pointer, origin);
        else lastTap = null;
        releaseCapture(pointer);
        return;
      }
      if (touchDragging) {
        // Keep ownership until the release is actually delivered. Clearing it
        // first would strand the host button down when the lift lands outside
        // the mapped image or the video collapsed.
        coalescer.flush();
        if (sendPointer(pointer, false, activeButton)) touchDragging = false;
        else releaseButton();
        releaseCapture(pointer);
        return;
      }
      releaseCapture(pointer);
      return;
    }
    if (!pressed) return;
    if (cancelled) {
      releaseButton();
      releaseCapture(pointer);
      return;
    }
    coalescer.flush();
    if (!sendPointer(pointer, false)) releaseButton();
    else pressed = false;
    releaseCapture(pointer);
  };
  const releaseCapture = (pointer: PointerEvent) => {
    try {
      element.releasePointerCapture?.(pointer.pointerId);
    } catch {
      /* Already released. */
    }
  };
  const cancel = (event: Event) => up(event, true);
  const move = (event: Event) => {
    const pointer = event as PointerEvent;
    if (options.acceptPointer && !options.acceptPointer(pointer)) return;
    if (isSecondaryTouch(pointer)) return;
    if (pointer.pointerType === "touch" && tapOrigin) {
      const travel =
        Math.abs(pointer.clientX - tapOrigin.clientX) +
        Math.abs(pointer.clientY - tapOrigin.clientY);
      if (travel <= dragThresholdPx) return;
      // Deliberate travel: commit the drag instead of waiting for a tap.
      cancelTapCandidate();
      lastTap = null;
      touchDragging = sendPointer(pointer, true, activeButton);
      return;
    }
    offerMove(pointer);
  };
  const multiTouch = (event: Event) => {
    if ((event as TouchEvent).touches.length <= 1) return;
    // The gesture belongs to the surface: cancel a pending tap, release an
    // established drag, and refuse the remaining contacts until all lift.
    touchGesture = true;
    cancelTapCandidate();
    lastTap = null;
    if (touchDragging || pressed) {
      pressed = false;
      touchDragging = false;
      coalescer.cancel();
      if (lastPosition)
        send({
          kind: "pointer",
          ...lastPosition,
          down: false,
          button: activeButton,
          space: "normalized",
        });
    }
  };
  const endTouch = (event: Event) => {
    // Only a full lift releases the gesture; one remaining finger must not
    // resume sending from the same gesture.
    if ((event as TouchEvent).touches.length === 0) touchGesture = false;
  };
  const mouseDown = (event: Event) => {
    const button = (event as MouseEvent).button;
    if (shouldCaptureClicks() && (button === 1 || button === 3 || button === 4))
      event.preventDefault?.();
  };
  const suppressCapturedClick = (event: Event) => {
    if (shouldCaptureClicks()) event.preventDefault?.();
  };
  const wheelStepper = createWheelStepper();
  const wheel = (event: Event) => {
    if (shouldCaptureClicks()) event.preventDefault?.();
    coalescer.flush();
    const { deltaY, deltaX = 0, deltaMode = 0 } = event as WheelEvent;
    const input = toWheelInput(deltaY, deltaX, deltaMode, wheelStepper);
    if (input.dx !== 0 || input.dy !== 0) send(input);
  };
  // A key press is a barrier: the host must not inject a key against the
  // previous pointer position. Registering here means the flush runs before the
  // keyboard capture attached after this module sends its own event.
  const keyBarrier = () => {
    coalescer.flush();
  };
  element.addEventListener("pointerdown", down);
  element.addEventListener("pointerup", up);
  element.addEventListener("pointercancel", cancel);
  element.addEventListener("lostpointercapture", cancel);
  element.addEventListener("pointermove", move);
  element.addEventListener("mousedown", mouseDown);
  element.addEventListener("auxclick", suppressCapturedClick);
  element.addEventListener("contextmenu", suppressCapturedClick);
  element.addEventListener("touchstart", multiTouch);
  element.addEventListener("touchend", endTouch);
  element.addEventListener("touchcancel", endTouch);
  element.addEventListener("blur", releaseButton);
  element.addEventListener("wheel", wheel, { passive: false });
  element.addEventListener("keydown", keyBarrier);
  element.addEventListener("keyup", keyBarrier);
  return () => {
    element.removeEventListener("pointerdown", down);
    element.removeEventListener("pointerup", up);
    element.removeEventListener("pointercancel", cancel);
    element.removeEventListener("lostpointercapture", cancel);
    element.removeEventListener("pointermove", move);
    element.removeEventListener("mousedown", mouseDown);
    element.removeEventListener("auxclick", suppressCapturedClick);
    element.removeEventListener("contextmenu", suppressCapturedClick);
    element.removeEventListener("touchstart", multiTouch);
    element.removeEventListener("touchend", endTouch);
    element.removeEventListener("touchcancel", endTouch);
    element.removeEventListener("blur", releaseButton);
    element.removeEventListener("wheel", wheel);
    element.removeEventListener("keydown", keyBarrier);
    element.removeEventListener("keyup", keyBarrier);
    cancelTapCandidate();
    touchGesture = false;
    // `releaseButton` owns clearing the pressed/dragging flags and flushes the
    // held move first, so detach ends at the last real position, not the press
    // point. Clearing here would make it skip the release.
    releaseButton();
    coalescer.cancel();
  };
}
