// Packs a drawn pet sheet into the petdex atlas: 8 columns by 9 rows of 192 x 208 cells.
//
// Portions Copyright (c) 2025 Nous Research. MIT License; see legal/third-party-notices.txt.
// The original is itself adapted from OpenAI's
// hatch-pet skill (Apache-2.0). The model never owns the layout: it draws rows of poses, and this
// slices them on the emptiest gaps, keys out the flat background, scales every pose by one shared
// factor, registers each row on a common baseline and centre, and writes the fixed grid. See
// app/skills/hatch/scripts/ for the Python original.
//
// Pure functions over RGBA pixels, so they run (and are tested) without a canvas.
import { FRAME_H, FRAME_W } from "./pet-sheet";

export const ATLAS_COLUMNS = 8;
export const ATLAS_ROWS = 9;
export const ATLAS_W = ATLAS_COLUMNS * FRAME_W;
export const ATLAS_H = ATLAS_ROWS * FRAME_H;

const ALPHA_SOLID = 40;
const BACKGROUND_TOLERANCE = 48;
const PAD = 8;
const MAX_SOURCE_PIXELS = 24_000_000;
const MIN_POSE_PIXELS = 12;

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type PackProblem = "too-big" | "empty" | "no-poses";

export class PackError extends Error {
  readonly problem: PackProblem;
  constructor(problem: PackProblem) {
    super(problem);
    this.name = "PackError";
    this.problem = problem;
  }
}

export interface PackOptions {
  /** Poses per row in the source. Defaults to 8. */
  columns?: number;
  /** Rows in the source. Defaults to 9, in petdex row order. */
  rows?: number;
}

function hasTransparency(src: Pixels): boolean {
  let clear = 0;
  for (let i = 3; i < src.data.length; i += 4) if (src.data[i] < 250) clear += 1;
  return clear > src.width * src.height * 0.02;
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** The flat colour around the art: the median of a ring of border samples. */
function borderColor(src: Pixels): [number, number, number] {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const take = (x: number, y: number) => {
    const i = (y * src.width + x) * 4;
    r.push(src.data[i]);
    g.push(src.data[i + 1]);
    b.push(src.data[i + 2]);
  };
  const stepX = Math.max(1, Math.floor(src.width / 64));
  const stepY = Math.max(1, Math.floor(src.height / 64));
  for (let x = 0; x < src.width; x += stepX) {
    take(x, 0);
    take(x, src.height - 1);
  }
  for (let y = 0; y < src.height; y += stepY) {
    take(0, y);
    take(src.width - 1, y);
  }
  return [medianOf(r), medianOf(g), medianOf(b)];
}

/** Makes the flat background transparent, reaching only what touches the border. */
export function keyBackground(src: Pixels): Pixels {
  const out = new Uint8ClampedArray(src.data);
  if (hasTransparency(src)) return { width: src.width, height: src.height, data: out };
  const [br, bg, bb] = borderColor(src);
  const limit = BACKGROUND_TOLERANCE * BACKGROUND_TOLERANCE;
  const near = (p: number) => {
    const i = p * 4;
    const dr = out[i] - br;
    const dg = out[i + 1] - bg;
    const db = out[i + 2] - bb;
    return dr * dr + dg * dg + db * db <= limit;
  };
  const { width, height } = src;
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (p: number) => {
    if (seen[p] === 0 && near(p)) {
      seen[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < width; x += 1) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width);
    push(y * width + width - 1);
  }
  while (stack.length > 0) {
    const p = stack.pop() as number;
    out[p * 4 + 3] = 0;
    const x = p % width;
    if (x > 0) push(p - 1);
    if (x < width - 1) push(p + 1);
    if (p >= width) push(p - width);
    if (p < width * (height - 1)) push(p + width);
  }
  return { width, height, data: out };
}

/** Opaque pixel count along each column of the band [y0, y1) or each row of the band [x0, x1). */
function occupancy(src: Pixels, axis: "x" | "y", from: number, to: number): number[] {
  const length = axis === "x" ? src.width : src.height;
  const raw = Array.from<number>({ length }).fill(0);
  if (axis === "x") {
    for (let y = from; y < to; y += 1) {
      for (let x = 0; x < src.width; x += 1) {
        if (src.data[(y * src.width + x) * 4 + 3] > ALPHA_SOLID) raw[x] += 1;
      }
    }
  } else {
    for (let y = 0; y < src.height; y += 1) {
      for (let x = from; x < to; x += 1) {
        if (src.data[(y * src.width + x) * 4 + 3] > ALPHA_SOLID) raw[y] += 1;
      }
    }
  }
  return raw.map((_, i) => (raw[i - 1] ?? 0) + raw[i] + (raw[i + 1] ?? 0));
}

/** `parts + 1` boundaries over [0, length): the emptiest position near each expected one. */
export function cutPoints(profile: number[], parts: number, evenly: boolean): number[] {
  const total = profile.length;
  const pitch = total / parts;
  const points = [0];
  for (let k = 1; k < parts; k += 1) {
    const want = Math.round(k * pitch);
    if (evenly) {
      points.push(want);
      continue;
    }
    const lo = Math.max(points[points.length - 1] + 4, want - Math.round(pitch * 0.4));
    const hi = Math.min(total - 1, want + Math.round(pitch * 0.4));
    let best = Math.min(Math.max(lo, 1), hi);
    for (let y = lo; y <= hi; y += 1) {
      if (
        profile[y] < profile[best] ||
        (profile[y] === profile[best] && Math.abs(y - want) < Math.abs(best - want))
      ) {
        best = y;
      }
    }
    points.push(best);
  }
  points.push(total);
  return points;
}

interface Pose {
  /** Source rectangle of the pose's opaque pixels. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Opaque-weighted centre column, in source pixels. */
  centerX: number;
}

function measurePose(src: Pixels, x0: number, y0: number, x1: number, y1: number): Pose | null {
  let minX = x1;
  let minY = y1;
  let maxX = x0 - 1;
  let maxY = y0 - 1;
  let weight = 0;
  let sumX = 0;
  let count = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const a = src.data[(y * src.width + x) * 4 + 3];
      if (a <= ALPHA_SOLID) continue;
      count += 1;
      weight += a;
      sumX += x * a;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (count < MIN_POSE_PIXELS) return null;
  return { x0: minX, y0: minY, x1: maxX + 1, y1: maxY + 1, centerX: sumX / weight };
}

/** Premultiplied sum of the source samples under one destination pixel, on a taps x taps grid. */
function sampleTaps(
  src: Pixels,
  pose: Pose,
  taps: number,
  step: number,
  anchorX: number,
  anchorY: number,
  offsetX: number,
  offsetY: number,
): { r: number; g: number; b: number; a: number } {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let ty = 0; ty < taps; ty += 1) {
    for (let tx = 0; tx < taps; tx += 1) {
      const sx = Math.floor(anchorX + (offsetX + (tx + 0.5) / taps) * step);
      const sy = Math.floor(anchorY + (offsetY + (ty + 0.5) / taps) * step);
      if (sx < pose.x0 || sx >= pose.x1 || sy < pose.y0 || sy >= pose.y1) continue;
      const i = (sy * src.width + sx) * 4;
      const alpha = src.data[i + 3] / 255;
      r += src.data[i] * alpha;
      g += src.data[i + 1] * alpha;
      b += src.data[i + 2] * alpha;
      a += alpha;
    }
  }
  return { r, g, b, a };
}

/** Draws one source rectangle, scaled by `scale`, so that (anchorX, anchorY) lands at (dx, dy). */
function drawScaled(
  src: Pixels,
  pose: Pose,
  scale: number,
  anchorX: number,
  anchorY: number,
  out: Pixels,
  cellX: number,
  cellY: number,
  dx: number,
  dy: number,
): void {
  const step = 1 / scale;
  const taps = Math.min(4, Math.max(1, Math.ceil(step)));
  const destLeft = Math.floor(dx - (anchorX - pose.x0) * scale);
  const destTop = Math.floor(dy - (anchorY - pose.y0) * scale);
  const destRight = Math.ceil(dx + (pose.x1 - anchorX) * scale);
  const destBottom = Math.ceil(dy + (pose.y1 - anchorY) * scale);
  for (let py = Math.max(0, destTop); py < Math.min(FRAME_H, destBottom); py += 1) {
    for (let px = Math.max(0, destLeft); px < Math.min(FRAME_W, destRight); px += 1) {
      const { r, g, b, a } = sampleTaps(src, pose, taps, step, anchorX, anchorY, px - dx, py - dy);
      if (a <= 0) continue;
      const o = ((cellY + py) * out.width + cellX + px) * 4;
      out.data[o] = Math.round(r / a);
      out.data[o + 1] = Math.round(g / a);
      out.data[o + 2] = Math.round(b / a);
      out.data[o + 3] = Math.round((a / (taps * taps)) * 255);
    }
  }
}

/**
 * Turns a drawn sheet into the 1536 x 1872 petdex atlas. `columns` x `rows` poses in petdex row
 * order, on a flat or transparent background, with spacing that need not be exact.
 */
export function packSheet(source: Pixels, options: PackOptions = {}): Pixels {
  const columns = Math.min(ATLAS_COLUMNS, Math.max(1, options.columns ?? ATLAS_COLUMNS));
  const rows = Math.min(ATLAS_ROWS, Math.max(1, options.rows ?? ATLAS_ROWS));
  if (source.width * source.height > MAX_SOURCE_PIXELS) throw new PackError("too-big");
  if (source.width < columns * 8 || source.height < rows * 8) throw new PackError("empty");
  const keyed = keyBackground(source);
  // A sheet that is already on the atlas grid has exact cell edges; cut it evenly.
  const onGrid =
    columns === ATLAS_COLUMNS &&
    rows === ATLAS_ROWS &&
    Math.abs(source.width - ATLAS_W) <= 6 &&
    Math.abs(source.height - ATLAS_H) <= 6;
  const rowCuts = cutPoints(occupancy(keyed, "y", 0, keyed.width), rows, onGrid);

  const poses: Array<Array<Pose | null>> = [];
  for (let row = 0; row < rows; row += 1) {
    const y0 = rowCuts[row];
    const y1 = rowCuts[row + 1];
    const colCuts = cutPoints(occupancy(keyed, "x", y0, y1), columns, onGrid);
    const line: Array<Pose | null> = [];
    for (let col = 0; col < columns; col += 1) {
      line.push(measurePose(keyed, colCuts[col], y0, colCuts[col + 1], y1));
    }
    poses.push(line);
  }
  const all = poses.flat().filter((pose): pose is Pose => pose !== null);
  if (all.length === 0) throw new PackError("no-poses");

  // One scale for the whole sheet, so the pet does not change size between poses or rows.
  const maxW = Math.max(...all.map((pose) => pose.x1 - pose.x0));
  const maxH = Math.max(...all.map((pose) => pose.y1 - pose.y0));
  const scale = Math.min((FRAME_W - 2 * PAD) / maxW, (FRAME_H - 2 * PAD) / maxH);

  const out: Pixels = {
    width: ATLAS_W,
    height: ATLAS_H,
    data: new Uint8ClampedArray(ATLAS_W * ATLAS_H * 4),
  };
  const baseline = FRAME_H - PAD;
  poses.forEach((line, row) => {
    const present = line.filter((pose): pose is Pose => pose !== null);
    if (present.length === 0) return;
    // Feet share a baseline within a row, so a jump keeps its arc and rows do not drift apart.
    const floor = Math.max(...present.map((pose) => pose.y1));
    line.forEach((pose, col) => {
      if (!pose) return;
      drawScaled(
        keyed,
        pose,
        scale,
        pose.centerX,
        pose.y1,
        out,
        col * FRAME_W,
        row * FRAME_H,
        FRAME_W / 2,
        baseline - (floor - pose.y1) * scale,
      );
    });
  });
  return out;
}
