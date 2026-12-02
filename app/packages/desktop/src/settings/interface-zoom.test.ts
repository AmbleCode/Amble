import { describe, expect, it } from "vitest";

import {
  DEFAULT_INTERFACE_ZOOM,
  INTERFACE_ZOOM_LEVELS,
  INTERFACE_ZOOM_RESET_LEVEL,
  isInterfaceZoomLevel,
  resolveInterfaceZoomKey,
  stepInterfaceZoom,
} from "./interface-zoom";

describe("interface-zoom", () => {
  it("preserves the legacy level list and order", () => {
    expect(INTERFACE_ZOOM_LEVELS).toEqual([75, 90, 100, 110, 125, 150, 175, 200]);
  });

  it("defaults and resets to 100", () => {
    expect(DEFAULT_INTERFACE_ZOOM).toBe(100);
    expect(INTERFACE_ZOOM_RESET_LEVEL).toBe(100);
  });

  it("accepts only listed levels", () => {
    for (const level of INTERFACE_ZOOM_LEVELS) {
      expect(isInterfaceZoomLevel(level)).toBe(true);
    }

    expect(isInterfaceZoomLevel(100.5)).toBe(false);
    expect(isInterfaceZoomLevel(0)).toBe(false);
    expect(isInterfaceZoomLevel(201)).toBe(false);
    expect(isInterfaceZoomLevel("110")).toBe(false);
    expect(isInterfaceZoomLevel(null)).toBe(false);
  });

  it("steps between adjacent levels", () => {
    expect(stepInterfaceZoom(110, 1)).toBe(125);
    expect(stepInterfaceZoom(110, -1)).toBe(100);
  });

  it("clamps at both ends without wrapping", () => {
    expect(stepInterfaceZoom(75, -1)).toBe(75);
    expect(stepInterfaceZoom(200, 1)).toBe(200);
    expect(stepInterfaceZoom(200, -1)).toBe(175);
    expect(stepInterfaceZoom(75, 1)).toBe(90);
  });

  it("falls back to the default before stepping an invalid current level", () => {
    expect(stepInterfaceZoom(137, 1)).toBe(110);
  });

  it("requires Ctrl or Meta and rejects Alt", () => {
    expect(
      resolveInterfaceZoomKey({ ctrlKey: false, metaKey: false, altKey: false, key: "+" }),
    ).toBeNull();
    expect(
      resolveInterfaceZoomKey({ ctrlKey: true, metaKey: false, altKey: true, key: "+" }),
    ).toBeNull();
    expect(
      resolveInterfaceZoomKey({ ctrlKey: false, metaKey: true, altKey: true, key: "-" }),
    ).toBeNull();
  });

  it("maps the legacy zoom keys", () => {
    expect(
      resolveInterfaceZoomKey({ ctrlKey: true, metaKey: false, altKey: false, key: "=" }),
    ).toEqual({ type: "step", direction: 1 });
    expect(
      resolveInterfaceZoomKey({ ctrlKey: true, metaKey: false, altKey: false, key: "+" }),
    ).toEqual({ type: "step", direction: 1 });
    expect(
      resolveInterfaceZoomKey({ ctrlKey: false, metaKey: true, altKey: false, key: "+" }),
    ).toEqual({ type: "step", direction: 1 });
    expect(
      resolveInterfaceZoomKey({ ctrlKey: true, metaKey: false, altKey: false, key: "-" }),
    ).toEqual({ type: "step", direction: -1 });
    expect(
      resolveInterfaceZoomKey({ ctrlKey: true, metaKey: false, altKey: false, key: "0" }),
    ).toEqual({ type: "reset" });
    expect(
      resolveInterfaceZoomKey({ ctrlKey: false, metaKey: true, altKey: false, key: "0" }),
    ).toEqual({ type: "reset" });
  });

  it("ignores every other key", () => {
    expect(
      resolveInterfaceZoomKey({ ctrlKey: true, metaKey: false, altKey: false, key: "x" }),
    ).toBeNull();
    expect(
      resolveInterfaceZoomKey({ ctrlKey: true, metaKey: false, altKey: false, key: "1" }),
    ).toBeNull();
  });
});
