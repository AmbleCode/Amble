import { FRAME_H, FRAME_W } from "./pet-sheet";

/** The part of every frame to draw so the art fills its space: a window inside the 192x208 cell. */
export interface SheetFit {
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
}

/** Art that already fills at least this much of the cell is left as drawn (petdex sheets do). */
const WELL_FILLED = 0.85;
/** What the typical pose is scaled up to fill, leaving a small margin so nothing is clipped. */
const TARGET_FILL = 0.94;
/** How much of the cell the larger poses may take after zooming before the zoom stops growing. */
const LARGE_POSE_FILL = 0.98;
/** Share of poses that must still fit whole after zooming; a few wide effect poses may clip. */
const FITTING_SHARE = 0.85;
/** Below this the change is not worth redrawing the sheet through a window. */
const MIN_ZOOM = 1.05;
const OPAQUE = 16;

interface CellBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function percentile(sorted: readonly number[], share: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))]!;
}

/**
 * Some sheets draw the character small in the middle of each cell, so it shows tiny in its tile.
 * This measures every pose, sizes the zoom to the typical pose (a few wide effect poses must not
 * make a small character count as well filled) and stops growing when most poses would no longer fit
 * whole. One window serves every frame, so the pet never changes size or jumps between frames. A
 * well-filled sheet, or one with no art, returns null and is drawn as before. `pixels` is the
 * sheet's RGBA data, `width`/`height` its size in pixels.
 */
export function fitSheetToArt(
  pixels: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): SheetFit | null {
  const columns = Math.max(1, Math.floor(width / FRAME_W));
  const cells = new Map<number, CellBox>();
  for (let y = 0; y < height; y += 1) {
    const cellY = Math.floor(y / FRAME_H);
    const localY = y % FRAME_H;
    for (let x = 0; x < width; x += 1) {
      if (pixels[(y * width + x) * 4 + 3]! <= OPAQUE) continue;
      const key = cellY * columns + Math.min(columns - 1, Math.floor(x / FRAME_W));
      const localX = x % FRAME_W;
      const box = cells.get(key);
      if (!box) cells.set(key, { minX: localX, minY: localY, maxX: localX, maxY: localY });
      else {
        if (localX < box.minX) box.minX = localX;
        if (localX > box.maxX) box.maxX = localX;
        if (localY < box.minY) box.minY = localY;
        if (localY > box.maxY) box.maxY = localY;
      }
    }
  }
  if (cells.size === 0) return null;

  const widths: number[] = [];
  const heights: number[] = [];
  const fills: number[] = [];
  let minX = FRAME_W;
  let minY = FRAME_H;
  let maxX = -1;
  let maxY = -1;
  for (const box of cells.values()) {
    const w = box.maxX - box.minX + 1;
    const h = box.maxY - box.minY + 1;
    widths.push(w);
    heights.push(h);
    fills.push(Math.max(w / FRAME_W, h / FRAME_H));
    minX = Math.min(minX, box.minX);
    maxX = Math.max(maxX, box.maxX);
    minY = Math.min(minY, box.minY);
    maxY = Math.max(maxY, box.maxY);
  }
  widths.sort((a, b) => a - b);
  heights.sort((a, b) => a - b);
  fills.sort((a, b) => a - b);

  const typical = percentile(fills, 0.5);
  if (typical >= WELL_FILLED) return null;
  const typicalW = percentile(widths, 0.5);
  const typicalH = percentile(heights, 0.5);
  const wanted = Math.min((TARGET_FILL * FRAME_W) / typicalW, (TARGET_FILL * FRAME_H) / typicalH);
  const room = Math.min(
    (LARGE_POSE_FILL * FRAME_W) / percentile(widths, FITTING_SHARE),
    (LARGE_POSE_FILL * FRAME_H) / percentile(heights, FITTING_SHARE),
  );
  const scale = Math.min(wanted, room);
  if (scale < MIN_ZOOM) return null;

  const artH = maxY - minY + 1;
  const srcW = Math.min(FRAME_W, FRAME_W / scale);
  const srcH = Math.min(FRAME_H, FRAME_H / scale);
  const centerX = (minX + maxX + 1) / 2;
  // Keep the pet on the same ground line it was drawn on: the window follows the art's bottom edge.
  const bottom = maxY + 1 + Math.max(0, (srcH - artH) / 2);
  return {
    srcX: clamp(centerX - srcW / 2, 0, FRAME_W - srcW),
    srcY: clamp(bottom - srcH, 0, FRAME_H - srcH),
    srcW,
    srcH,
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
