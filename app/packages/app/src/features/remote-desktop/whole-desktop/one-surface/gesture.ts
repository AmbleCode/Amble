import type { TrackpadContact, TrackpadPhase } from "../trackpad-gesture";
import type { PointerAccelerator } from "./accelerate";

/** Travel beyond which a touch is a slide and no longer a tap. It is above the pointer's own tap limit. */
export const SLIDE_SLOP_PX = 12;

export interface SurfaceTouchState {
  stateID: number;
  /** Travel since the touch began. */
  dx: number;
  dy: number;
  numberActiveTouches: number;
}

/**
 * One touch on the one-surface keyboard is either a tap that types or a slide that moves the
 * pointer, never both. A touch that stays inside the slop and lifts is a tap at the point it
 * began. A touch that leaves it becomes a slide for the rest of that touch and sends the same
 * pointer contacts the trackpad does. A second finger cancels the touch: it neither types nor
 * leaves the pointer held.
 */
export function createOneSurfaceGesture(options: {
  allowed(): boolean;
  /** A tap at the point the touch began. */
  tap(point: { x: number; y: number }): void;
  /** Pointer contacts for a slide, in the trackpad's own contact shape. */
  contact(phase: TrackpadPhase, contact: TrackpadContact): void;
  /** Fires when a touch begins or stops being a tap candidate, for key highlighting. */
  pressed?(point: { x: number; y: number } | null): void;
  /** Present only while the speed curve is on. */
  accelerator?(): PointerAccelerator | null;
}) {
  interface Touch {
    stateID: number;
    origin: { x: number; y: number };
    phase: "tap" | "slide" | "ignored";
    contactId: number;
  }
  let touch: Touch | null = null;
  let sequence = 0;
  const contactAt = (state: SurfaceTouchState): TrackpadContact => {
    const shaper = options.accelerator?.() ?? null;
    const point = shaper
      ? shaper.shape({ x: state.dx, y: state.dy })
      : { x: state.dx, y: state.dy };
    return { pointerId: touch?.contactId ?? 0, clientX: point.x, clientY: point.y };
  };
  const finish = () => {
    if (touch) options.pressed?.(null);
    touch = null;
    options.accelerator?.()?.reset();
  };
  const cancel = () => {
    if (touch?.phase === "slide")
      options.contact(
        "cancel",
        contactAt({ stateID: touch.stateID, dx: 0, dy: 0, numberActiveTouches: 1 }),
      );
    finish();
  };
  return {
    cancel,
    begin(state: SurfaceTouchState, origin: { x: number; y: number }) {
      cancel();
      if (!options.allowed()) return;
      sequence = sequence === Number.MAX_SAFE_INTEGER ? 1 : sequence + 1;
      const shaper = options.accelerator?.() ?? null;
      shaper?.reset();
      // The first step is timed from the start of the touch.
      shaper?.shape({ x: 0, y: 0 });
      touch = {
        stateID: state.stateID,
        origin,
        phase: state.numberActiveTouches > 1 ? "ignored" : "tap",
        contactId: sequence,
      };
      if (touch.phase === "tap") options.pressed?.(origin);
    },
    move(state: SurfaceTouchState) {
      if (!touch || touch.stateID !== state.stateID) return;
      if (!options.allowed() || !Number.isFinite(state.dx) || !Number.isFinite(state.dy)) {
        cancel();
        return;
      }
      if (state.numberActiveTouches > 1 && touch.phase !== "ignored") {
        cancel();
        // Keep ignoring this touch until every finger lifts.
        touch = { stateID: state.stateID, origin: { x: 0, y: 0 }, phase: "ignored", contactId: 0 };
        return;
      }
      if (touch.phase === "tap" && Math.hypot(state.dx, state.dy) > SLIDE_SLOP_PX) {
        touch.phase = "slide";
        options.pressed?.(null);
        options.contact("begin", { pointerId: touch.contactId, clientX: 0, clientY: 0 });
      }
      if (touch.phase === "slide") options.contact("move", contactAt(state));
    },
    end(state: SurfaceTouchState) {
      if (!touch || touch.stateID !== state.stateID) return;
      const current = touch;
      if (current.phase === "tap" && options.allowed()) options.tap(current.origin);
      else if (current.phase === "slide")
        options.contact(options.allowed() ? "end" : "cancel", contactAt(state));
      finish();
    },
  };
}
