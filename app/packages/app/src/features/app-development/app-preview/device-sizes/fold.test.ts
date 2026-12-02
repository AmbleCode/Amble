import { describe, expect, test } from "vitest";
import { DEVICE_SIZE_PRESETS } from "./catalog";
import { resolveFoldLayout, type DeviceFold } from "./fold";

const duo: DeviceFold = { orientation: "vertical", hingeWidth: 34, kind: "dual-screen" };
const native = { width: 1114, height: 720 };

describe("resolveFoldLayout", () => {
  test("places two equal screens either side of the hinge", () => {
    const layout = resolveFoldLayout(duo, native, native);
    expect(layout?.segments).toEqual([
      { x: 0, y: 0, width: 540, height: 720 },
      { x: 574, y: 0, width: 540, height: 720 },
    ]);
    expect(layout?.hinge).toEqual({ x: 540, y: 0, width: 34, height: 720 });
    expect(layout?.displayFeature).toEqual({
      orientation: "vertical",
      offset: 540,
      maskLength: 34,
    });
  });

  test("turns the fold with the rotated viewport", () => {
    const layout = resolveFoldLayout(duo, native, { width: 720, height: 1114 });
    expect(layout?.orientation).toBe("horizontal");
    expect(layout?.segments[0]).toEqual({ x: 0, y: 0, width: 720, height: 540 });
    expect(layout?.segments[1]).toEqual({ x: 0, y: 574, width: 720, height: 540 });
    expect(layout?.displayFeature).toEqual({
      orientation: "horizontal",
      offset: 540,
      maskLength: 34,
    });
  });

  test("a continuous display splits with a zero-width hinge", () => {
    const flexible: DeviceFold = { orientation: "vertical", hingeWidth: 0, kind: "flexible" };
    const layout = resolveFoldLayout(
      flexible,
      { width: 890, height: 626 },
      { width: 890, height: 626 },
    );
    expect(layout?.segments.map((segment) => segment.width)).toEqual([445, 445]);
    expect(layout?.displayFeature.maskLength).toBe(0);
  });

  test("never assumes a fold position for a custom size", () => {
    expect(resolveFoldLayout(duo, native, { width: 1000, height: 700 })).toBeNull();
  });

  test("caps an implausible hinge so the screens stay usable", () => {
    const wide: DeviceFold = { orientation: "vertical", hingeWidth: 900, kind: "dual-screen" };
    const layout = resolveFoldLayout(wide, native, native);
    expect(layout?.hinge.width).toBe(Math.floor(1114 * 0.25));
    expect(layout!.segments[0].width + layout!.hinge.width + layout!.segments[1].width).toBe(1114);
  });
});

describe("catalog folds", () => {
  const folded = DEVICE_SIZE_PRESETS.filter((preset) => preset.fold);

  test("the two dual-display devices carry fold geometry", () => {
    expect(folded.map((preset) => preset.id).sort()).toEqual([
      "iphone-duo-inner",
      "surface-duo-open",
    ]);
  });

  test("a fold preset resolves to two non-empty screens at its own size", () => {
    for (const preset of folded) {
      const layout = resolveFoldLayout(
        preset.fold!,
        { width: preset.width!, height: preset.height! },
        { width: preset.width!, height: preset.height! },
      );
      expect(layout?.segments.every((segment) => segment.width > 0 && segment.height > 0)).toBe(
        true,
      );
    }
  });
});
