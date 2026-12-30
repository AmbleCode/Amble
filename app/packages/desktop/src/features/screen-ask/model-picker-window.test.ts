import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: { isPackaged: true }, BrowserWindow: class {} }));

const overlay = { x: 100, y: 0, width: 1920, height: 1080 };

describe("where the model picker opens", () => {
  it("goes below the button, or above it, and stays on the overlay's screen", async () => {
    const { pickerBounds } = await import("./model-picker-window.js");
    expect(pickerBounds(overlay, { x: 700, y: 100, width: 200, height: 30 })).toEqual({
      x: 490,
      y: 138,
      width: 820,
      height: 560,
    });
    expect(pickerBounds(overlay, { x: 0, y: 1000, width: 200, height: 30 })).toEqual({
      x: 100,
      y: 432,
      width: 820,
      height: 560,
    });
  });
});
