/**
 * A pointer-speed curve: slow slides keep their size, quick slides travel farther. The scale
 * grows linearly with speed between two speeds and is capped, so a flick never throws the
 * pointer across the screen. It is written from the idea alone and holds no pointer state of
 * its own beyond the last sample.
 */
export const ACCELERATION_SLOW_PX_PER_MS = 0.4;
export const ACCELERATION_FAST_PX_PER_MS = 2;
export const ACCELERATION_MAX_SCALE = 3;

export function accelerationScale(pxPerMs: number): number {
  if (!Number.isFinite(pxPerMs) || pxPerMs <= ACCELERATION_SLOW_PX_PER_MS) return 1;
  const t = Math.min(
    1,
    (pxPerMs - ACCELERATION_SLOW_PX_PER_MS) /
      (ACCELERATION_FAST_PX_PER_MS - ACCELERATION_SLOW_PX_PER_MS),
  );
  return 1 + t * (ACCELERATION_MAX_SCALE - 1);
}

export interface PathPoint {
  x: number;
  y: number;
}

/**
 * Turns a finger's travel since the start of a contact into the same kind of path with each step
 * scaled by speed. Callers feed it the raw cumulative travel and send on whatever it returns.
 */
export function createPointerAccelerator(now: () => number = Date.now) {
  let last: { raw: PathPoint; at: number } | null = null;
  let shaped: PathPoint = { x: 0, y: 0 };
  return {
    reset() {
      last = null;
      shaped = { x: 0, y: 0 };
    },
    shape(raw: PathPoint): PathPoint {
      const at = now();
      if (last) {
        const dx = raw.x - last.raw.x;
        const dy = raw.y - last.raw.y;
        const elapsed = Math.max(1, at - last.at);
        const scale = accelerationScale(Math.hypot(dx, dy) / elapsed);
        shaped = { x: shaped.x + dx * scale, y: shaped.y + dy * scale };
      } else shaped = { x: raw.x, y: raw.y };
      last = { raw: { ...raw }, at };
      return shaped;
    },
  };
}
export type PointerAccelerator = ReturnType<typeof createPointerAccelerator>;
