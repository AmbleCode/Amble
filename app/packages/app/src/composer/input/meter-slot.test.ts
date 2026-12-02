import { describe, expect, it } from "vitest";
import { resolveCompactMeterSlotPlacement, type CompactMeterSlotInput } from "./meter-slot";

const base: CompactMeterSlotInput = {
  usageInRow: false,
  toolbarLayout: { x: 13, y: 70 },
  rightGroupLayout: { x: 200, y: 2 },
  indicatorAnchor: { x: 40, y: 0 },
  textSurfaceY: 8,
  topInset: 8,
};

describe("compact meter slot placement", () => {
  it("anchors to the toolbar row and releases the right edge when the row has room", () => {
    expect(resolveCompactMeterSlotPlacement({ ...base, usageInRow: true })).toEqual({
      left: 253,
      right: "auto",
      top: 72,
      floating: false,
    });
  });

  it("floats as a full-width strip that ends at the capsule's inner right edge", () => {
    expect(resolveCompactMeterSlotPlacement(base)).toEqual({
      left: 0,
      right: 0,
      top: 16,
      floating: true,
    });
  });

  it("states both horizontal insets in every placement so a stale left cannot linger", () => {
    for (const usageInRow of [true, false]) {
      const placement = resolveCompactMeterSlotPlacement({ ...base, usageInRow });
      expect(typeof placement.left).toBe("number");
      expect(placement.right).not.toBeUndefined();
    }
  });

  it("sits level with the first line of text however far the surface is offset", () => {
    expect(resolveCompactMeterSlotPlacement({ ...base, textSurfaceY: 30 }).top).toBe(38);
  });

  it.each([369, 375, 393, 402, 440, 500])(
    "centers the native floating wheel on the Send/Stop column inside a %spt capsule",
    (width) => {
      const border = 1;
      const padding = 12;
      const target = 44;
      const ring = 32;
      const overlayLayout = { x: border, y: border, width: width - 2 * border };
      const floatingRightEdge = width - border - padding;
      const placement = resolveCompactMeterSlotPlacement({
        ...base,
        overlayLayout,
        floatingRightEdge,
      });
      const right = placement.right as number;
      const targetRight = overlayLayout.x + overlayLayout.width - right;
      const wheelCenter = targetRight - target / 2;
      const sendCenter = floatingRightEdge - target / 2;
      expect(wheelCenter).toBe(sendCenter);
      expect(width - targetRight).toBe(border + padding);
      expect(width - (wheelCenter + ring / 2)).toBe(border + padding + (target - ring) / 2);
    },
  );

  it("converts an offset native overlay to capsule coordinates without a padding nudge", () => {
    const overlayLayout = { x: 13.333, y: 9.333, width: 367.333 };
    const floatingRightEdge = 356.333;
    const placement = resolveCompactMeterSlotPlacement({
      ...base,
      overlayLayout,
      floatingRightEdge,
      textSurfaceY: 40.333,
    });
    expect(overlayLayout.x + overlayLayout.width - (placement.right as number)).toBeCloseTo(
      floatingRightEdge,
    );
    expect(overlayLayout.y + placement.top).toBeCloseTo(48.333);
  });

  it("keeps native row placement on the reserved anchor after converting the overlay origin", () => {
    const overlayLayout = { x: 13, y: 9, width: 367 };
    const placement = resolveCompactMeterSlotPlacement({
      ...base,
      usageInRow: true,
      overlayLayout,
      floatingRightEdge: 356,
    });
    expect(overlayLayout.x + placement.left).toBe(253);
    expect(overlayLayout.y + placement.top).toBe(72);
    expect(placement.right).toBe("auto");
  });

  it("keeps a wider native Free count pill inside the same right content inset", () => {
    const overlayLayout = { x: 1, y: 1, width: 367 };
    const placement = resolveCompactMeterSlotPlacement({
      ...base,
      overlayLayout,
      floatingRightEdge: 356,
    });
    const pillWidth = 100;
    const pillRight = overlayLayout.x + overlayLayout.width - (placement.right as number);
    expect(pillRight).toBe(356);
    expect(pillRight - pillWidth).toBeGreaterThan(13);
  });
});
