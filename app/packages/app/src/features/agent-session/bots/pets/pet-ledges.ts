// Where a wandering pet can stand. Portions Copyright (c) 2025 Nous Research. MIT License; see
// legal/third-party-notices.txt. Everything here is pure: the caller measures the page
// and passes the rectangles in.

/**
 * A horizontal surface the pet can stand and walk on. `y` is the line its feet rest on;
 * `left`/`right` bound the pet's top-left x so the whole sprite stays on the ledge.
 */
export interface Ledge {
  y: number;
  left: number;
  right: number;
}

export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Elements the pet may perch on. Add `data-pet-perch` to any surface to grow the playground. */
export const PERCH_SELECTOR = "[data-composer-input], [data-pet-perch]";

// Sprites carry a few px of transparent padding below the feet; sink the pet by this much so the
// visible feet meet the surface instead of hovering above it.
const FEET_DROP_PX = 4;
export const GROUND_EPS = 2;
export const GRAVITY_PX_PER_S2 = 1800;
export const HOP_MS = 650;
const MIN_PERCH_WIDTH_EXTRA = 2;
const HEADROOM_PX = 0;

/** The y a pet of height `petH` rests at when standing on `ledge`. */
export function groundTop(ledge: Ledge, petH: number): number {
  return ledge.y - petH + FEET_DROP_PX;
}

/** Do the x-ranges of two ledges overlap enough to step across? */
export function overlapsX(from: Ledge, to: Ledge): boolean {
  return Math.min(from.right, to.right) > Math.max(from.left, to.left) + MIN_PERCH_WIDTH_EXTRA;
}

/**
 * The highest surface at or below the pet's feet under its current x: what it stands on, or what
 * it would fall onto. Falls back to the floor (always `ledges[0]`).
 */
export function resolveLedge(ledges: readonly Ledge[], x: number, y: number, petH: number): Ledge {
  const bottom = y + petH;
  let best: Ledge | null = null;
  for (const ledge of ledges) {
    if (x < ledge.left - 2 || x > ledge.right + 2) continue;
    if (ledge.y >= bottom - GROUND_EPS - FEET_DROP_PX && (!best || ledge.y < best.y)) best = ledge;
  }
  return best ?? ledges[0];
}

/**
 * The walkable surfaces right now: the window floor, plus each perch with room above it for the
 * pet. Surfaces too narrow, without headroom, off-screen or flush with the floor are skipped.
 */
export function buildLedges(
  petW: number,
  petH: number,
  viewport: { width: number; height: number },
  perches: readonly Rect[],
): Ledge[] {
  const ledges: Ledge[] = [
    { left: 0, right: Math.max(0, viewport.width - petW), y: viewport.height },
  ];
  for (const rect of perches) {
    const left = Math.max(0, rect.left);
    const right = Math.min(viewport.width - petW, rect.right - petW);
    if (right <= left + 2) continue;
    if (rect.top - petH < HEADROOM_PX) continue;
    if (rect.top > viewport.height - 8 || viewport.height - rect.top < 12) continue;
    ledges.push({ left, right, y: rect.top });
  }
  return ledges;
}

/** Ledges the pet can hop to from `from`: higher or lower surfaces it overlaps. */
export function reachableLedges(ledges: readonly Ledge[], from: Ledge): Ledge[] {
  return ledges.filter((ledge) => ledge !== from && ledge.y !== from.y && overlapsX(from, ledge));
}

export type WanderPlan =
  | { kind: "walk"; target: number }
  | { kind: "hop"; to: Ledge; landingX: number };

/**
 * What to do next on `ledge`: usually walk to a new spot on it, sometimes hop to a neighbouring
 * surface when one is reachable.
 */
export function nextWanderPlan(
  ledges: readonly Ledge[],
  ledge: Ledge,
  x: number,
  random: () => number = Math.random,
  hopChance = 0.3,
): WanderPlan {
  const neighbours = reachableLedges(ledges, ledge);
  if (neighbours.length > 0 && random() < hopChance) {
    const to = neighbours[Math.floor(random() * neighbours.length)];
    const low = Math.max(ledge.left, to.left);
    const high = Math.min(ledge.right, to.right);
    const landingX = Math.max(
      to.left,
      Math.min(to.right, low + random() * Math.max(0, high - low)),
    );
    return { kind: "hop", to, landingX };
  }
  const span = Math.max(0, ledge.right - ledge.left);
  const spread = 60;
  let target = ledge.left + random() * span;
  if (span > spread && Math.abs(target - x) < spread) {
    target = x < ledge.left + span / 2 ? ledge.right : ledge.left;
  }
  return { kind: "walk", target };
}

/** Position partway through a hop: horizontal glide with an arc that peaks mid-flight. */
export function hopPosition(
  from: { x: number; y: number },
  to: { x: number; y: number },
  progress: number,
  arcHeight = 70,
): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, progress));
  const lift = Math.sin(Math.PI * t) * arcHeight;
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - lift };
}

/** One step of a fall onto `groundY`, landing exactly on it. */
export function fallStep(
  y: number,
  velocity: number,
  groundY: number,
  dtMs: number,
): { y: number; velocity: number; landed: boolean } {
  const dt = Math.max(0, dtMs) / 1000;
  const nextVelocity = velocity + GRAVITY_PX_PER_S2 * dt;
  const nextY = y + nextVelocity * dt;
  if (nextY >= groundY) return { y: groundY, velocity: 0, landed: true };
  return { y: nextY, velocity: nextVelocity, landed: false };
}
