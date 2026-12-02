/**
 * Pure geometry for the screenshot crop tool.
 *
 * Selection happens in displayed-image coordinates and is scaled to the source
 * image before cropping, so the same numbers work at any screen size. Everything
 * here is integer pixel math with no image or DOM access.
 */

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropSize {
  width: number;
  height: number;
}

/** Smallest useful crop in source pixels; a tap never creates a sliver. */
export const MIN_CROP_SIZE = 24;

function positiveInteger(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

export function fullCropRect(size: CropSize): CropRect {
  return {
    x: 0,
    y: 0,
    width: positiveInteger(size.width),
    height: positiveInteger(size.height),
  };
}

/** Build a positive rect from a drag's anchor and current point. */
export function normalizeDragRect(
  start: { x: number; y: number },
  end: { x: number; y: number },
): CropRect {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  return {
    x: positiveInteger(x),
    y: positiveInteger(y),
    width: positiveInteger(Math.abs(end.x - start.x)),
    height: positiveInteger(Math.abs(end.y - start.y)),
  };
}

/** Keep a rect inside its bounds and at least `min` on each side. */
export function clampCropRect(
  rect: CropRect,
  bounds: CropSize,
  min: number = MIN_CROP_SIZE,
): CropRect {
  const boundWidth = positiveInteger(bounds.width);
  const boundHeight = positiveInteger(bounds.height);
  const targetMin = Math.max(1, Math.min(min, Math.min(boundWidth, boundHeight) || 1));
  const width = Math.min(Math.max(positiveInteger(rect.width), targetMin), boundWidth);
  const height = Math.min(Math.max(positiveInteger(rect.height), targetMin), boundHeight);
  return {
    x: Math.min(positiveInteger(rect.x), Math.max(0, boundWidth - width)),
    y: Math.min(positiveInteger(rect.y), Math.max(0, boundHeight - height)),
    width,
    height,
  };
}

/** Scale a rect from one coordinate space to another, preserving its bounds. */
export function scaleCropRect(rect: CropRect, from: CropSize, to: CropSize): CropRect {
  const scaleX = from.width > 0 ? to.width / from.width : 1;
  const scaleY = from.height > 0 ? to.height / from.height : 1;
  return clampCropRect(
    {
      x: rect.x * scaleX,
      y: rect.y * scaleY,
      width: rect.width * scaleX,
      height: rect.height * scaleY,
    },
    to,
    1,
  );
}

/** Fit an image inside a container while preserving its aspect ratio. */
export function fitCropSize(natural: CropSize, container: CropSize): CropSize {
  if (natural.width < 1 || natural.height < 1 || container.width < 1 || container.height < 1)
    return { width: 0, height: 0 };
  const scale = Math.min(container.width / natural.width, container.height / natural.height);
  return {
    width: Math.max(1, Math.floor(natural.width * scale)),
    height: Math.max(1, Math.floor(natural.height * scale)),
  };
}
