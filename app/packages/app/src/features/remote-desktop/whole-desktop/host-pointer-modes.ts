import { hostSupportsPointerMode, type StreamPointerMode } from "@getpaseo/protocol/remote-desktop";

/**
 * What this viewer may send for one session. A host that never advertised a mode, a view-only
 * session, and a session without the direct input channel (relative motion and pen strokes are too
 * frequent for the daemon relay) all get absolute pointer input only, exactly as before.
 */
export function sessionPointerModes(input: {
  control: boolean;
  directInput: boolean;
  advertised: readonly StreamPointerMode[] | undefined;
}): StreamPointerMode[] {
  if (!input.control || !input.directInput) return [];
  return [...(input.advertised ?? [])];
}

export interface PointerForwarding {
  relative: boolean;
  pen: boolean;
  touch: boolean;
}

/** The modes both chosen by the person and supported by the host. */
export function pointerForwarding(
  choices: { capturedMouse: boolean; sendPenTouch: boolean },
  modes: readonly StreamPointerMode[],
): PointerForwarding {
  return {
    relative: choices.capturedMouse && hostSupportsPointerMode(modes, "relative"),
    pen: choices.sendPenTouch && hostSupportsPointerMode(modes, "pen"),
    touch: choices.sendPenTouch && hostSupportsPointerMode(modes, "touch"),
  };
}
