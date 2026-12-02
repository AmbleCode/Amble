// Animation state derivation and sizing. Portions Copyright (c) 2025 Nous Research. MIT License;
// see legal/third-party-notices.txt.
import type { PetState } from "./pet-sheet";

export interface PetActivity {
  busy?: boolean;
  awaitingInput?: boolean;
  error?: boolean;
  /** A turn just finished cleanly (a short beat). */
  justCompleted?: boolean;
  /** A larger piece of work just finished (a short beat). */
  celebrate?: boolean;
}

/**
 * Failure, then celebration, then a clean finish, then waiting on the person, then work, then
 * rest. Waiting outranks work because the turn is paused on the person, not progressing.
 */
export function derivePetState(activity: PetActivity): PetState {
  if (activity.error) return "failed";
  if (activity.celebrate) return "jump";
  if (activity.justCompleted) return "wave";
  if (activity.awaitingInput) return "waiting";
  if (activity.busy) return "run";
  return "idle";
}

export const PET_SCALE_MIN = 0.5;
export const PET_SCALE_MAX = 2.5;
export const PET_SCALE_DEFAULT = 1;
export const PET_BASE_SIZE = 96;
export const PET_SCALE_STEP = 0.1;

export function clampPetScale(scale: number): number {
  if (!Number.isFinite(scale)) return PET_SCALE_DEFAULT;
  return Math.min(PET_SCALE_MAX, Math.max(PET_SCALE_MIN, Math.round(scale * 100) / 100));
}

/** Scroll up to grow, down to shrink; a notch is one step. */
export function nextScaleFromWheel(scale: number, deltaY: number): number {
  if (deltaY === 0) return clampPetScale(scale);
  return clampPetScale(scale + (deltaY < 0 ? PET_SCALE_STEP : -PET_SCALE_STEP));
}

const LINES: Partial<Record<PetState, readonly string[]>> = {
  run: ["working…", "on it…", "crunching…", "tinkering…", "heads down…"],
  failed: ["hit a snag", "welp", "that broke", "oof"],
  waiting: ["your turn", "all yours", "over to you", "awaiting orders"],
  wave: ["done!", "all finished", "that's it"],
};

/** A short line for the speech bubble, or null at rest. Avoids repeating the current line. */
export function bubbleLine(state: PetState, previous: string, random: () => number = Math.random) {
  const lines = LINES[state];
  if (!lines?.length) return null;
  if (lines.length === 1) return lines[0];
  let next = previous;
  while (next === previous) next = lines[Math.floor(random() * lines.length)];
  return next;
}
