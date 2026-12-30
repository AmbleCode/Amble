import type { PointerAccelerator } from "./one-surface/accelerate";

export type TrackpadPhase = "begin" | "move" | "end" | "cancel";
export interface TrackpadContact {
  pointerId: number;
  clientX: number;
  clientY: number;
}
export interface TrackpadGestureState {
  stateID: number;
  dx: number;
  dy: number;
  numberActiveTouches: number;
}

/** One pad contact owns either cursor movement or scrolling until every finger lifts. */
export function createTrackpadGesture(options: {
  allowed(): boolean;
  contact(phase: TrackpadPhase, point: TrackpadContact): void;
  scroll(dx: number, dy: number): void;
  /** Present only while pointer acceleration is on; absent leaves every contact as the finger moved. */
  shape?(): PointerAccelerator | null;
}) {
  let current: (TrackpadGestureState & { contactId: number }) | null = null;
  let contactSequence = 0;
  let scrolling = false;
  let remainder = { x: 0, y: 0 };
  const point = (state: TrackpadGestureState): TrackpadContact => {
    const shaper = options.shape?.() ?? null;
    const shaped = shaper ? shaper.shape({ x: state.dx, y: state.dy }) : null;
    return {
      pointerId: current?.contactId ?? 0,
      clientX: shaped ? shaped.x : state.dx,
      clientY: shaped ? shaped.y : state.dy,
    };
  };
  const cancel = () => {
    if (current && !scrolling) options.contact("cancel", point(current));
    current = null;
    scrolling = false;
    remainder = { x: 0, y: 0 };
  };
  const steps = (value: number) => Math.max(-4, Math.min(4, Math.trunc(value / 24)));
  return {
    cancel,
    begin(state: TrackpadGestureState) {
      cancel();
      if (!options.allowed()) return;
      // Native PanResponder stateID is Math.random(), not a DOM pointer ID.
      // Give the input owner an integer identity for this pad gesture only.
      contactSequence = contactSequence === Number.MAX_SAFE_INTEGER ? 1 : contactSequence + 1;
      current = { ...state, contactId: contactSequence };
      options.shape?.()?.reset();
      options.contact("begin", point(state));
      if (state.numberActiveTouches > 1) {
        options.contact("cancel", point(state));
        scrolling = true;
      }
    },
    move(state: TrackpadGestureState) {
      if (!current || current.stateID !== state.stateID) return;
      if (!options.allowed() || !Number.isFinite(state.dx) || !Number.isFinite(state.dy)) {
        cancel();
        return;
      }
      if (state.numberActiveTouches > 1 && !scrolling) {
        options.contact("cancel", point(current));
        scrolling = true;
      }
      if (scrolling) {
        // Do not resume cursor movement or synthesize a click with the remaining finger.
        if (state.numberActiveTouches > 1) {
          remainder.x = Math.max(-96, Math.min(96, remainder.x + state.dx - current.dx));
          remainder.y = Math.max(-96, Math.min(96, remainder.y + state.dy - current.dy));
          const dx = steps(remainder.x),
            dy = steps(remainder.y);
          if (dx || dy) {
            options.scroll(dx ? -dx : 0, dy ? -dy : 0);
            remainder.x -= dx * 24;
            remainder.y -= dy * 24;
          }
        }
      } else options.contact("move", point(state));
      current = { ...state, contactId: current.contactId };
    },
    end(state: TrackpadGestureState) {
      if (!current || current.stateID !== state.stateID) return;
      if (!scrolling) options.contact(options.allowed() ? "end" : "cancel", point(state));
      current = null;
      scrolling = false;
      remainder = { x: 0, y: 0 };
    },
  };
}
