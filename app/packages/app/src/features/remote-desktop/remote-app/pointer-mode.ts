import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { NATIVE_TRACKPAD_POINTER_SOURCE } from "./native-page-helpers.generated";

export type DesktopPointerMode = "direct" | "trackpad";
export interface TrackpadContact {
  pointerId: number;
  clientX: number;
  clientY: number;
}

/** Pure client cursor owner. Serialized into the authored page; no host authority. */
export function createTrackpadPointer(
  send: (event: StreamInputEvent) => void,
  move: (event: StreamInputEvent & { kind: "pointer" }) => void,
  cancelMove: () => void,
  initialSensitivity = 1,
) {
  // Keep this closure self-contained: the native page uses the same generated owner.
  const boundedSensitivity = (value: number) =>
    Number.isFinite(value) ? Math.max(0.5, Math.min(1.5, value)) : 1;
  let sensitivity = boundedSensitivity(initialSensitivity);
  let point = { x: 8192, y: 8192 };
  let contact: (TrackpadContact & { startX: number; startY: number; moved: boolean }) | null = null;
  let dragging = false;
  const pointer = (down: boolean, button: "left" | "right" = "left") =>
    send({ kind: "pointer", ...point, down, button, space: "normalized" });
  const release = () => {
    cancelMove();
    contact = null;
    if (dragging) {
      dragging = false;
      pointer(false);
    }
  };
  return {
    release,
    setSensitivity(value: number) {
      sensitivity = boundedSensitivity(value);
    },
    begin(event: TrackpadContact) {
      if (contact || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
      contact = { ...event, startX: event.clientX, startY: event.clientY, moved: false };
    },
    move(event: TrackpadContact, width: number, height: number) {
      if (
        !contact ||
        contact.pointerId !== event.pointerId ||
        ![event.clientX, event.clientY, width, height].every(Number.isFinite) ||
        width <= 0 ||
        height <= 0
      )
        return;
      const bound = (n: number) => Math.round(Math.max(0, Math.min(16384, n)));
      point = {
        x: bound(point.x + ((event.clientX - contact.clientX) / width) * 16384 * sensitivity),
        y: bound(point.y + ((event.clientY - contact.clientY) / height) * 16384 * sensitivity),
      };
      contact.moved ||=
        Math.hypot(event.clientX - contact.startX, event.clientY - contact.startY) > 10;
      contact.clientX = event.clientX;
      contact.clientY = event.clientY;
      move({ kind: "pointer", ...point, space: "normalized" });
    },
    end(event: TrackpadContact, cancelled = false) {
      if (!contact || contact.pointerId !== event.pointerId) return;
      const tap =
        !cancelled &&
        !contact.moved &&
        !dragging &&
        Number.isFinite(event.clientX) &&
        Number.isFinite(event.clientY) &&
        Math.hypot(event.clientX - contact.startX, event.clientY - contact.startY) <= 10;
      contact = null;
      if (cancelled) {
        release();
        return;
      }
      if (dragging) {
        dragging = false;
        pointer(false);
      } else if (tap) {
        pointer(true);
        pointer(false);
      }
    },
    setDragging(active: boolean) {
      if (active === dragging) return;
      dragging = active;
      pointer(active);
      // An explicit drag action cancels a previous tap candidate.
      if (contact) contact.moved = true;
    },
    rightClick() {
      release();
      pointer(true, "right");
      pointer(false, "right");
    },
  };
}

export function nativeTrackpadPointerSource(): string {
  return NATIVE_TRACKPAD_POINTER_SOURCE;
}
