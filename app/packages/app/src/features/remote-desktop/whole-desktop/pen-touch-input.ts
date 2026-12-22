import {
  POINTER_PRESSURE_MAX,
  TOUCH_MAX_CONTACTS,
  type StreamInputEvent,
} from "@getpaseo/protocol/remote-desktop";
import {
  normalizePointerPosition,
  videoSurfaceRect,
  type PointerInputElement,
  type PointerSurfaceRect,
} from "../remote-app/pointer-input";

/**
 * Pen and multi-touch forwarding for the whole-desktop viewer, from DOM Pointer Events.
 *
 * It only claims pointers the person asked to forward and the host advertised: a pen when pen
 * forwarding is on, and a finger only in direct touch mode. A claimed pointer never also reaches
 * the mouse path, so a stroke is never a stroke plus a click. The trackpad mode is untouched: a
 * finger in it is never claimed.
 *
 * Motion is coalesced to the newest sample per contact and rate limited as a whole, because a
 * ten-finger gesture would otherwise outrun the host's own bound. A press, a lift and a cancel are
 * never delayed or dropped, and every one is preceded by the motion it follows, so a stroke ends
 * where the pen was.
 */

/** Pen and touch motion together never exceeds this many events a second. */
export const PEN_TOUCH_MAX_MOTION_PER_SECOND = 240;

export interface PenTouchModes {
  pen: boolean;
  touch: boolean;
}

export interface PenTouchOptions {
  element: PointerInputElement & { style?: { touchAction?: string } };
  send(event: StreamInputEvent): void;
  /** True only while the session is live control. */
  active(): boolean;
  modes(): PenTouchModes;
  /** Direct touch is the only mode in which fingers are forwarded as touch. */
  touchMode(): "direct" | "trackpad";
  getFit?(): "contain" | "cover";
  now?(): number;
  requestFrame?(run: () => void): unknown;
  cancelFrame?(handle: unknown): void;
}

interface PointerData {
  pointerId: number;
  pointerType: string;
  clientX: number;
  clientY: number;
  pressure?: number;
  tiltX?: number;
  tiltY?: number;
  buttons?: number;
  button?: number;
  preventDefault?(): void;
  stopImmediatePropagation?(): void;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** 0..1 browser pressure as the wire's 0..1024. */
export function wirePressure(pressure: number | undefined): number {
  if (typeof pressure !== "number" || !Number.isFinite(pressure)) return 0;
  return Math.round(clamp(pressure, 0, 1) * POINTER_PRESSURE_MAX);
}

/** Degrees as whole numbers inside the wire's -90..90. */
export function wireTilt(degrees: number | undefined): number {
  if (typeof degrees !== "number" || !Number.isFinite(degrees)) return 0;
  return Math.round(clamp(degrees, -90, 90));
}

export function attachPenTouchInput(options: PenTouchOptions) {
  const { element } = options;
  const now = options.now ?? (() => performance.now());
  const requestFrame =
    options.requestFrame ??
    ((run: () => void) =>
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(run)
        : setTimeout(run, 8));
  const cancelFrame =
    options.cancelFrame ??
    ((handle: unknown) => {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle as number);
      else clearTimeout(handle as ReturnType<typeof setTimeout>);
    });
  const fit = () => options.getFit?.() ?? "contain";

  let disposed = false;
  // Pen state.
  let penDown = false;
  let penInRange = false;
  let penLast: { x: number; y: number } | null = null;
  let penPending: StreamInputEvent | null = null;
  // Touch state: pointer id to contact slot, last sent point per slot, newest unsent move per slot.
  const slots = new Map<number, number>();
  const lastPoint = new Map<number, { x: number; y: number }>();
  const touchPending = new Map<number, StreamInputEvent>();
  let frame: unknown = null;
  let windowStart = -Infinity;
  let windowCount = 0;

  const send = (event: StreamInputEvent) => {
    try {
      options.send(event);
    } catch {
      /* A failing route must not strand a contact. */
    }
  };

  const budget = (): boolean => {
    const at = now();
    if (at - windowStart >= 1000) {
      windowStart = at;
      windowCount = 0;
    }
    if (windowCount >= PEN_TOUCH_MAX_MOTION_PER_SECOND) return false;
    windowCount += 1;
    return true;
  };
  const schedule = () => {
    if (frame === null) frame = requestFrame(drain);
  };
  /** Sends the newest pending motion while the budget lasts; the rest waits for the next frame. */
  const drain = () => {
    frame = null;
    if (penPending && budget()) {
      send(penPending);
      penPending = null;
    }
    for (const [slot, event] of touchPending) {
      if (!budget()) break;
      send(event);
      touchPending.delete(slot);
    }
    if (penPending || touchPending.size > 0) schedule();
  };
  /** A press, lift or cancel goes after the motion it follows, so nothing ends in the wrong place. */
  const flushPen = () => {
    if (penPending) send(penPending);
    penPending = null;
  };
  const flushTouch = (slot: number) => {
    const event = touchPending.get(slot);
    if (event) send(event);
    touchPending.delete(slot);
  };

  const position = (event: PointerData, requireInside: boolean) => {
    const image: PointerSurfaceRect = videoSurfaceRect(element, fit());
    if (
      requireInside &&
      (event.clientX < image.left ||
        event.clientX > image.left + image.width ||
        event.clientY < image.top ||
        event.clientY > image.top + image.height)
    )
      return null;
    return normalizePointerPosition(image, event.clientX, event.clientY);
  };

  const claims = (event: PointerData): "pen" | "touch" | null => {
    const modes = options.modes();
    if (event.pointerType === "pen" && modes.pen) return "pen";
    if (event.pointerType === "touch" && modes.touch && options.touchMode() === "direct")
      return "touch";
    return null;
  };

  const penSample = (
    phase: "hover" | "down" | "move" | "up" | "leave" | "cancel",
    point: { x: number; y: number },
    event?: PointerData,
  ): StreamInputEvent => {
    const buttons = event?.buttons ?? 0;
    const contact = phase === "down" || phase === "move";
    return {
      kind: "pen",
      phase,
      x: point.x,
      y: point.y,
      space: "normalized",
      pressure: contact ? wirePressure(event?.pressure) : 0,
      tiltX: wireTilt(event?.tiltX),
      tiltY: wireTilt(event?.tiltY),
      barrel: (buttons & 2) !== 0,
      eraser: (buttons & 32) !== 0,
    };
  };

  /**
   * Ends what the pen holds. A lift ends the stroke and keeps the pen hovering. A cancel or a leave
   * ends it and takes the pen out of range; the host treats a cancel as both, so a stroke that was
   * taken away is never completed on the remote side.
   */
  const penEnd = (phase: "up" | "cancel" | "leave", event?: PointerData) => {
    flushPen();
    const point = (event ? position(event, false) : null) ?? penLast;
    if (point) {
      if (phase === "up") {
        if (penDown) send(penSample("up", point, event));
      } else if (penDown) send(penSample("cancel", point, event));
      else if (penInRange) send(penSample("leave", point, event));
    }
    penDown = false;
    if (phase !== "up") penInRange = false;
  };

  const touchSample = (
    phase: "down" | "move" | "up" | "cancel",
    slot: number,
    point: { x: number; y: number },
    event: PointerData,
  ): StreamInputEvent => ({
    kind: "touch",
    phase,
    id: slot,
    x: point.x,
    y: point.y,
    space: "normalized",
    pressure: wirePressure(event.pressure),
  });
  const freeSlot = (): number | null => {
    const used = new Set(slots.values());
    for (let slot = 0; slot < TOUCH_MAX_CONTACTS; slot++) if (!used.has(slot)) return slot;
    return null;
  };
  const touchEnd = (event: PointerData, phase: "up" | "cancel") => {
    const slot = slots.get(event.pointerId);
    if (slot === undefined) return;
    flushTouch(slot);
    const point = position(event, false) ?? lastPoint.get(slot);
    if (point) send(touchSample(phase, slot, point, event));
    slots.delete(event.pointerId);
    lastPoint.delete(slot);
  };

  const onDown = (raw: unknown) => {
    const event = raw as PointerData;
    const kind = claims(event);
    if (!kind) return;
    event.stopImmediatePropagation?.();
    event.preventDefault?.();
    if (!options.active()) return;
    try {
      element.setPointerCapture?.(event.pointerId);
    } catch {
      /* Synthetic pointers have no capture target. */
    }
    element.focus?.();
    if (kind === "pen") {
      // The tip, or the eraser end. A barrel button alone is not a contact.
      if (event.button !== undefined && event.button !== 0 && event.button !== 5) return;
      const point = position(event, true);
      if (!point) return;
      flushPen();
      if (!penInRange) {
        penInRange = true;
        send(penSample("hover", point, event));
      }
      penDown = true;
      penLast = point;
      send(penSample("down", point, event));
      return;
    }
    if (slots.has(event.pointerId)) return;
    const point = position(event, true);
    const slot = freeSlot();
    if (!point || slot === null) return;
    slots.set(event.pointerId, slot);
    lastPoint.set(slot, point);
    send(touchSample("down", slot, point, event));
  };
  const onMove = (raw: unknown) => {
    const event = raw as PointerData;
    const kind = claims(event);
    if (!kind) return;
    event.stopImmediatePropagation?.();
    if (!options.active()) return;
    if (kind === "pen") {
      const point = position(event, !penDown);
      if (!point) {
        if (penInRange && !penDown) penEnd("leave");
        return;
      }
      penLast = point;
      penInRange = true;
      penPending = penSample(penDown ? "move" : "hover", point, event);
      schedule();
      return;
    }
    const slot = slots.get(event.pointerId);
    if (slot === undefined) return;
    const point = position(event, false);
    if (!point) return;
    lastPoint.set(slot, point);
    touchPending.set(slot, touchSample("move", slot, point, event));
    schedule();
  };
  const onUp = (raw: unknown) => {
    const event = raw as PointerData;
    const kind = claims(event);
    if (!kind) return;
    event.stopImmediatePropagation?.();
    try {
      element.releasePointerCapture?.(event.pointerId);
    } catch {
      /* Already released. */
    }
    if (kind === "pen") penEnd("up", event);
    else touchEnd(event, "up");
  };
  const onCancel = (raw: unknown) => {
    const event = raw as PointerData;
    const kind = claims(event);
    if (!kind) return;
    event.stopImmediatePropagation?.();
    if (kind === "pen") penEnd("cancel", event);
    else touchEnd(event, "cancel");
  };
  /** Capture is released after every normal lift, so only a contact that is still down was taken away. */
  const onLostCapture = (raw: unknown) => {
    const event = raw as PointerData;
    const kind = claims(event);
    if (!kind) return;
    if (kind === "pen" ? penDown : slots.has(event.pointerId)) onCancel(raw);
  };
  const onLeave = (raw: unknown) => {
    const event = raw as PointerData;
    if (event.pointerType !== "pen" || !claims(event)) return;
    // A stroke keeps going outside the screen while the pen holds the capture.
    if (!penDown) penEnd("leave", event);
  };
  /** Cancels everything held. Called when control ends, focus is lost or the options change. */
  const release = () => {
    if (frame !== null) cancelFrame(frame);
    frame = null;
    penPending = null;
    touchPending.clear();
    if (penDown || penInRange) penEnd("cancel");
    for (const [pointerId, slot] of Array.from(slots)) {
      const point = lastPoint.get(slot);
      if (point)
        send({
          kind: "touch",
          phase: "cancel",
          id: slot,
          x: point.x,
          y: point.y,
          space: "normalized",
        });
      slots.delete(pointerId);
      lastPoint.delete(slot);
    }
    penInRange = false;
    penDown = false;
  };
  const watchActive = () => {
    const modes = options.modes();
    const live = options.active();
    if ((penDown || penInRange) && (!live || !modes.pen)) release();
    else if (slots.size > 0 && (!live || !modes.touch || options.touchMode() !== "direct"))
      release();
  };

  const events: Array<[string, (event: never) => void]> = [
    ["pointerdown", onDown],
    ["pointermove", onMove],
    ["pointerup", onUp],
    ["pointercancel", onCancel],
    ["lostpointercapture", onLostCapture],
    ["pointerleave", onLeave],
  ];
  for (const [type, listener] of events) element.addEventListener(type, listener, true);
  const timer = setInterval(watchActive, 250);
  const blur = () => release();
  if (typeof window !== "undefined") window.addEventListener("blur", blur);

  return {
    release,
    detach() {
      if (disposed) return;
      release();
      disposed = true;
      clearInterval(timer);
      for (const [type, listener] of events) element.removeEventListener(type, listener, true);
      if (typeof window !== "undefined") window.removeEventListener("blur", blur);
    },
  };
}
