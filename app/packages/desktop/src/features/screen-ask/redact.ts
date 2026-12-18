export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 32-bit pixels, alpha in the fourth byte (Electron's bitmap layout). */
export interface Bitmap {
  width: number;
  height: number;
  data: Buffer;
}

/** The part of `rect` inside a `width` x `height` picture, in whole pixels, or null. */
export function clipRect(rect: Rect, width: number, height: number): Rect | null {
  const left = Math.max(0, Math.floor(rect.x));
  const top = Math.max(0, Math.floor(rect.y));
  const right = Math.min(width, Math.ceil(rect.x + rect.width));
  const bottom = Math.min(height, Math.ceil(rect.y + rect.height));
  if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top)
    return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Paints opaque black over each rectangle, in place. */
export function blackOut(bitmap: Bitmap, rects: readonly Rect[]): void {
  for (const rect of rects) {
    const area = clipRect(rect, bitmap.width, bitmap.height);
    if (!area) continue;
    const row = Buffer.alloc(area.width * 4);
    for (let index = 3; index < row.length; index += 4) row[index] = 255;
    for (let y = area.y; y < area.y + area.height; y += 1)
      row.copy(bitmap.data, (y * bitmap.width + area.x) * 4);
  }
}

/** A screen rectangle in the pixels of a picture whose top left is at `origin`. */
export function toPictureRect(
  rect: Rect,
  origin: { x: number; y: number },
  scale: number,
  margin = 0,
): Rect {
  return {
    x: (rect.x - origin.x - margin) * scale,
    y: (rect.y - origin.y - margin) * scale,
    width: (rect.width + margin * 2) * scale,
    height: (rect.height + margin * 2) * scale,
  };
}
