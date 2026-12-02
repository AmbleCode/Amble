/**
 * Frame-polling policy for the live simulator preview.
 *
 * Every captured frame costs relay WebSocket messages: the capture request, the
 * frame metadata and each frame chunk. The hosted relay runs on Cloudflare's
 * free daily request budget, so a fixed 20 fps poll burns the budget while the
 * user is idle. Poll at the interactive rate while the user is interacting, cap
 * changed content on relayed sessions, then back off to a slow idle poll.
 * Direct/LAN sessions never touch the relay and keep the active rate.
 */
export const ACTIVE_FRAME_INTERVAL_MS = 50;

/** The interactive rate holds for this long after the last input or capture start. */
export const INTERACTION_ACTIVE_WINDOW_MS = 2_000;

/**
 * Changed-content cap for relayed sessions after the interaction window. Animated
 * or video-like content never produces an unchanged frame, so without this cap the
 * viewer streams at the active rate for as long as it stays open.
 */
export const RELAYED_CHANGED_FRAME_INTERVAL_MS = 250;

/** Interval by consecutive unchanged frames; the last entry is the idle rate. */
export const UNCHANGED_FRAME_INTERVALS_MS = [250, 500, 1_000, 2_000] as const;

export function frameIntervalForUnchangedStreak(streak: number): number {
  if (!Number.isFinite(streak) || streak < 1) return ACTIVE_FRAME_INTERVAL_MS;
  const index = Math.min(Math.floor(streak), UNCHANGED_FRAME_INTERVALS_MS.length) - 1;
  return UNCHANGED_FRAME_INTERVALS_MS[index];
}

/**
 * The delay before the next capture. `relayed` is true only for sessions delivered
 * through the hosted relay (paid remote access); direct and LAN sessions keep the
 * active rate while the picture changes. Both paths back off identically once
 * frames stop changing.
 */
export function frameIntervalForCapture(input: {
  interacting: boolean;
  unchangedStreak: number;
  relayed: boolean;
}): number {
  if (input.interacting) return ACTIVE_FRAME_INTERVAL_MS;
  if (input.unchangedStreak >= 1) return frameIntervalForUnchangedStreak(input.unchangedStreak);
  return input.relayed ? RELAYED_CHANGED_FRAME_INTERVAL_MS : ACTIVE_FRAME_INTERVAL_MS;
}

/**
 * The pause after a capture. At the active rate a direct session counts the interval from the
 * start of the capture, so a capture that already took longer is followed at once. A relayed
 * session keeps its whole pause because every capture costs relay messages, and the idle
 * back-off keeps its whole pause everywhere.
 */
export function delayBeforeNextCapture(input: {
  interacting: boolean;
  unchangedStreak: number;
  relayed: boolean;
  captureMs: number;
}): number {
  const interval = frameIntervalForCapture(input);
  if (input.relayed || interval !== ACTIVE_FRAME_INTERVAL_MS) return interval;
  return Math.max(0, interval - Math.max(0, input.captureMs));
}

export function framesEqual(previous: Uint8Array, next: Uint8Array): boolean {
  if (previous === next) return true;
  if (previous.byteLength !== next.byteLength) return false;
  for (let index = 0; index < previous.byteLength; index += 1) {
    if (previous[index] !== next[index]) return false;
  }
  return true;
}

/**
 * The comparison counter only advances while the interactive window has passed,
 * so the hot path at the active rate pays no frame comparison.
 */
export function nextUnchangedStreak(input: {
  previousFrame: Uint8Array | null;
  nextFrame: Uint8Array;
  unchangedStreak: number;
  interacting: boolean;
}): number {
  if (input.interacting) return 0;
  return input.previousFrame !== null && framesEqual(input.previousFrame, input.nextFrame)
    ? input.unchangedStreak + 1
    : 0;
}
