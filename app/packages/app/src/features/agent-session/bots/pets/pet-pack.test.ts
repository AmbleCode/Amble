import { describe, expect, it } from "vitest";
import {
  ATLAS_H,
  ATLAS_W,
  PackError,
  cutPoints,
  keyBackground,
  packSheet,
  type Pixels,
} from "./pet-pack";
import { FRAME_H, FRAME_W } from "./pet-sheet";

function blank(width: number, height: number, color: [number, number, number, number]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(color, i);
  return { width, height, data };
}

function fill(p: Pixels, x0: number, y0: number, w: number, h: number, color: number[]) {
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) p.data.set(color, (y * p.width + x) * 4);
  }
}

/** Opaque bounding box of one atlas cell. */
function cellBox(atlas: Pixels, col: number, row: number) {
  let minX = FRAME_W;
  let minY = FRAME_H;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < FRAME_H; y += 1) {
    for (let x = 0; x < FRAME_W; x += 1) {
      const i = ((row * FRAME_H + y) * atlas.width + col * FRAME_W + x) * 4;
      if (atlas.data[i + 3] > 40) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  return maxX < 0 ? null : { minX, maxX, minY, maxY };
}

// A 3 x 2 sheet of 100 x 100 poses on white; the pet is a 40 x 50 block that wobbles in each pose.
function wobblySheet(): Pixels {
  const sheet = blank(300, 200, [255, 255, 255, 255]);
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const wobble = [-12, 0, 9][col];
      fill(
        sheet,
        col * 100 + 30 + wobble,
        row * 100 + 20 + (col === 1 ? -6 : 0),
        40,
        50,
        [200, 40, 40, 255],
      );
    }
  }
  return sheet;
}

describe("keyBackground", () => {
  it("clears a flat border colour but keeps a same-coloured island inside the art", () => {
    const sheet = blank(60, 60, [255, 255, 255, 255]);
    fill(sheet, 10, 10, 40, 40, [20, 20, 200, 255]);
    fill(sheet, 25, 25, 10, 10, [255, 255, 255, 255]);
    const keyed = keyBackground(sheet);
    expect(keyed.data[3]).toBe(0);
    expect(keyed.data[(30 * 60 + 30) * 4 + 3]).toBe(255);
  });

  it("leaves a sheet that already has transparency alone", () => {
    const sheet = blank(40, 40, [0, 0, 0, 0]);
    fill(sheet, 10, 10, 10, 10, [9, 9, 9, 255]);
    expect(keyBackground(sheet).data).toEqual(sheet.data);
  });
});

describe("cutPoints", () => {
  it("cuts on the emptiest gap near the expected position", () => {
    const profile = Array.from<number>({ length: 100 }).fill(10);
    profile[47] = 0;
    expect(cutPoints(profile, 2, false)).toEqual([0, 47, 100]);
  });

  it("cuts evenly when asked", () => {
    expect(cutPoints(Array.from<number>({ length: 90 }).fill(1), 3, true)).toEqual([0, 30, 60, 90]);
  });
});

describe("packSheet", () => {
  it("writes the 1536 x 1872 atlas and centres every pose on one baseline", () => {
    const atlas = packSheet(wobblySheet(), { columns: 3, rows: 2 });
    expect(atlas.width).toBe(ATLAS_W);
    expect(atlas.height).toBe(ATLAS_H);
    const boxes = [0, 1, 2].map((col) => cellBox(atlas, col, 0));
    for (const box of boxes) {
      expect(box).not.toBeNull();
      const center = ((box?.minX ?? 0) + (box?.maxX ?? 0)) / 2;
      expect(Math.abs(center - FRAME_W / 2)).toBeLessThan(2);
    }
    // The raised pose keeps its lift relative to the row's lowest pose; the others share the floor.
    expect(boxes[0]?.maxY).toBe(boxes[2]?.maxY);
    expect((boxes[1]?.maxY ?? 0) < (boxes[0]?.maxY ?? 0)).toBe(true);
    // Rows that were not drawn stay empty.
    expect(cellBox(atlas, 0, 5)).toBeNull();
  });

  it("scales every pose by the same factor", () => {
    const atlas = packSheet(wobblySheet(), { columns: 3, rows: 2 });
    const widths = [0, 1, 2].map((col) => {
      const box = cellBox(atlas, col, 1);
      return (box?.maxX ?? 0) - (box?.minX ?? 0);
    });
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  });

  it("rebuilds a sheet that is already an atlas without losing its poses", () => {
    const sheet = blank(ATLAS_W, ATLAS_H, [0, 0, 0, 0]);
    fill(sheet, 60, 40, 70, 120, [10, 200, 10, 255]);
    fill(sheet, FRAME_W + 20, 30, 80, 120, [10, 200, 10, 255]);
    const atlas = packSheet(sheet);
    expect(cellBox(atlas, 0, 0)).not.toBeNull();
    expect(cellBox(atlas, 1, 0)).not.toBeNull();
    expect(cellBox(atlas, 2, 0)).toBeNull();
  });

  it("refuses a sheet with no poses", () => {
    expect(() => packSheet(blank(400, 400, [255, 255, 255, 255]), { columns: 2, rows: 2 })).toThrow(
      PackError,
    );
  });
});
