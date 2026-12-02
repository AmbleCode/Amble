// The wander for a floating pet. Portions Copyright (c) 2025 Nous Research. MIT License; see
// legal/third-party-notices.txt. The decision and motion are pure so they
// can be tested, and the surface is the window's bottom edge only.

export const ROAM_SPEED_PX_PER_S = 44;
const MIN_PAUSE_MS = 2500;
const MAX_PAUSE_MS = 6500;
const MIN_TRAVEL_PX = 60;

export interface RoamStep {
  x: number;
  direction: -1 | 0 | 1;
  arrived: boolean;
}

/** Move toward the target for `dtMs`, stopping exactly on it. */
export function stepRoam(x: number, target: number, dtMs: number): RoamStep {
  const distance = target - x;
  if (Math.abs(distance) < 0.5) return { x: target, direction: 0, arrived: true };
  const travel = (ROAM_SPEED_PX_PER_S * Math.max(0, dtMs)) / 1000;
  const direction = distance > 0 ? 1 : -1;
  if (travel >= Math.abs(distance)) return { x: target, direction: 0, arrived: true };
  return { x: x + direction * travel, direction, arrived: false };
}

/** A new spot to walk to, far enough away to read as a walk. */
export function pickRoamTarget(
  x: number,
  maxX: number,
  random: () => number = Math.random,
): number {
  if (maxX <= MIN_TRAVEL_PX) return Math.max(0, Math.min(x, maxX));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = random() * maxX;
    if (Math.abs(candidate - x) >= MIN_TRAVEL_PX) return candidate;
  }
  return x < maxX / 2 ? maxX : 0;
}

export function pickPauseMs(random: () => number = Math.random): number {
  return MIN_PAUSE_MS + random() * (MAX_PAUSE_MS - MIN_PAUSE_MS);
}
