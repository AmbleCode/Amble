import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: {}, BrowserWindow: vi.fn(), screen: {} }));

describe("chat window bounds", () => {
  it("sits at the bottom right of the work area, on any display", async () => {
    const { chatBounds } = await import("./chat-window.js");
    expect(chatBounds({ x: -1920, y: 40, width: 1920, height: 1040 })).toEqual({
      x: -444,
      y: 536,
      width: 420,
      height: 520,
    });
  });

  it("never exceeds a small work area", async () => {
    const { chatBounds } = await import("./chat-window.js");
    expect(chatBounds({ x: 0, y: 0, width: 400, height: 300 })).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    });
  });
});
