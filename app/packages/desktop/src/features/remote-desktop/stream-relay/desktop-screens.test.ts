import { describe, expect, test } from "vitest";
import { matchDesktopScreens, matchWindowsDesktopScreens } from "./desktop-screens.js";

test("Windows retains actual OS displays while UAC hides capture sources", () => {
  const input = {
    sources: [],
    displays: [
      { id: 1, bounds: { x: 0, y: 0, width: 1280, height: 720 } },
      { id: 2, bounds: { x: -1280, y: 0, width: 1280, height: 720 } },
    ],
    dipToScreenPoint: (point: { x: number; y: number }) => point,
  };
  const hidden = matchWindowsDesktopScreens(input);
  expect(hidden.screens.map((item) => item.descriptor.id)).toEqual([
    "desktop-screen-1",
    "desktop-screen-2",
  ]);
  expect(hidden.screens[1]?.target.screenBounds?.x).toBe(-1280);
  const ordinary = matchWindowsDesktopScreens({
    ...input,
    sources: [{ id: "screen:11:0", display_id: "1", name: "Display" }],
  });
  expect(ordinary.screens[0]?.target).toEqual(hidden.screens[0]?.target);
  expect(matchWindowsDesktopScreens({ ...input, displays: [] }).screens).toEqual([]);
});

const primary = { id: 42, bounds: { x: 100, y: 50, width: 1440, height: 900 } };
const secondary = { id: 43, bounds: { x: 1540, y: 50, width: 1280, height: 800 } };

describe("desktop screen matching", () => {
  test.each([30, 59.94, undefined, 0, NaN, Infinity, 1001])(
    "publishes only measured valid display cadence (%s)",
    (displayFrequency) => {
      const result = matchDesktopScreens({
        sources: [{ id: "screen:0:0", name: "Display", display_id: "42" }],
        displays: [{ ...primary, displayFrequency }],
        platform: "win32",
      });
      expect(result.screens[0]?.descriptor.refreshHz).toBe(
        displayFrequency === 30 || displayFrequency === 59.94 ? displayFrequency : undefined,
      );
    },
  );
  test("advertises every connected screen with its own capture source and input bounds", () => {
    const result = matchDesktopScreens({
      sources: [
        { id: "screen:1:0", name: "Screen 2", display_id: "43" },
        { id: "screen:0:0", name: "Screen 1", display_id: "42" },
      ],
      displays: [primary, secondary],
      platform: "darwin",
    });
    expect(result.screens.map(({ descriptor }) => descriptor.id)).toEqual([
      "desktop-screen-43",
      "desktop-screen-42",
    ]);
    expect(result.screens.map(({ target }) => target.rawSourceId)).toEqual([
      "screen:1:0",
      "screen:0:0",
    ]);
    expect(result.screens.map(({ target }) => target.screenBounds)).toEqual([
      { x: 1540, y: 50, width: 1280, height: 800 },
      { x: 100, y: 50, width: 1440, height: 900 },
    ]);
    expect(result.unmatchedSourceCount).toBe(0);
  });

  test("maps exact display ids and retains screen-specific input bounds", () => {
    const result = matchDesktopScreens({
      sources: [{ id: "screen:0:0", name: "Screen 1", display_id: "42" }],
      displays: [primary, secondary],
      platform: "darwin",
    });
    expect(result).toMatchObject({ unmatchedSourceCount: 0, singleDisplayFallback: false });
    expect(result.screens).toEqual([
      {
        descriptor: { id: "desktop-screen-42", label: "Screen 1", width: 1440, height: 900 },
        target: {
          rawSourceId: "screen:0:0",
          displayId: "42",
          screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
        },
      },
    ]);
  });

  test("accepts a missing display id only when one screen source and one display exist", () => {
    const result = matchDesktopScreens({
      sources: [{ id: "screen:0:0", name: "Entire Screen", display_id: "" }],
      displays: [primary],
      platform: "darwin",
    });
    expect(result.screens).toHaveLength(1);
    expect(result.singleDisplayFallback).toBe(true);
  });

  test("never substitutes one physical display for a different reported display id", () => {
    const result = matchDesktopScreens({
      sources: [{ id: "screen:0:0", name: "Other screen", display_id: "5" }],
      displays: [primary],
      platform: "darwin",
    });
    expect(result.screens).toEqual([]);
    expect(result.singleDisplayFallback).toBe(false);
    expect(result.unmatchedSourceCount).toBe(1);
  });

  test("does not guess an input display when multiple screens are present", () => {
    const result = matchDesktopScreens({
      sources: [
        { id: "screen:0:0", name: "Screen 1", display_id: "" },
        { id: "screen:1:0", name: "Screen 2", display_id: "" },
      ],
      displays: [primary, secondary],
      platform: "darwin",
    });
    expect(result.screens).toEqual([]);
    expect(result.unmatchedSourceCount).toBe(2);
  });

  test("converts Windows input bounds from DIP while keeping capture dimensions", () => {
    const result = matchDesktopScreens({
      sources: [{ id: "screen:0:0", name: "Screen 1", display_id: "42" }],
      displays: [primary],
      platform: "win32",
      dipToScreenPoint: ({ x, y }) => ({ x: x * 2, y: y * 2 }),
    });
    expect(result.screens[0]?.descriptor).toMatchObject({ width: 1440, height: 900 });
    expect(result.screens[0]?.target.screenBounds).toEqual({
      x: 200,
      y: 100,
      width: 2880,
      height: 1800,
    });
  });
});
