import { describe, expect, it } from "vitest";
import {
  isOpaqueAt,
  OVERLAY_BUBBLE_ROOM,
  OVERLAY_PAD,
  overlayWindowSize,
  readOverlayControl,
  readOverlayState,
  resizeAnchoredAtFeet,
  zoomedRoom,
} from "./overlay-protocol";

const good = {
  spritesheetUrl: "https://assets.petdex.dev/pets/fox/sprite.webp",
  state: "run",
  size: 96,
  line: "working…",
  burst: 2,
};

describe("readOverlayState", () => {
  it("accepts a well-formed state", () => {
    expect(readOverlayState(good)).toEqual(good);
    expect(readOverlayState({ ...good, line: null })).toMatchObject({ line: null });
  });
  it("rejects anything out of range or of the wrong type", () => {
    expect(readOverlayState(null)).toBeNull();
    expect(readOverlayState({ ...good, spritesheetUrl: "http://x/y.webp" })).toBeNull();
    expect(readOverlayState({ ...good, spritesheetUrl: "javascript:alert(1)" })).toBeNull();
    expect(readOverlayState({ ...good, spritesheetUrl: "data:text/html,x" })).toBeNull();
    expect(readOverlayState({ ...good, state: "dance" })).toBeNull();
    expect(readOverlayState({ ...good, size: 4 })).toBeNull();
    expect(readOverlayState({ ...good, size: 5000 })).toBeNull();
    expect(readOverlayState({ ...good, size: Number.NaN })).toBeNull();
    expect(readOverlayState({ ...good, burst: 1.5 })).toBeNull();
    expect(readOverlayState({ ...good, line: 5 })).toBeNull();
  });
});

describe("readOverlayControl", () => {
  it("reads each control the app window acts on", () => {
    expect(readOverlayControl({ type: "ready" })).toEqual({ type: "ready" });
    expect(readOverlayControl({ type: "closed" })).toEqual({ type: "closed" });
    expect(readOverlayControl({ type: "scale", direction: 1 })).toEqual({
      type: "scale",
      direction: 1,
    });
    const bounds = { x: 1, y: 2, width: 3, height: 4 };
    expect(readOverlayControl({ type: "bounds", bounds })).toEqual({ type: "bounds", bounds });
  });
  it("accepts ask as a pet control", () => {
    expect(readOverlayControl({ type: "ask" })).toEqual({ type: "ask" });
  });
  it("drops the rest", () => {
    expect(readOverlayControl({ type: "scale", direction: 3 })).toBeNull();
    expect(readOverlayControl({ type: "bounds", bounds: { x: "a" } })).toBeNull();
    expect(readOverlayControl({ type: "toggle-app" })).toBeNull();
    expect(readOverlayControl("closed")).toBeNull();
  });
});

describe("window sizing", () => {
  it("makes room for the pet, its bubble and padding", () => {
    const size = overlayWindowSize(96);
    expect(size.height).toBe(96 + OVERLAY_BUBBLE_ROOM + OVERLAY_PAD);
    expect(size.width).toBeGreaterThanOrEqual(160);
    expect(overlayWindowSize(300).width).toBeGreaterThan(overlayWindowSize(96).width);
  });
  it("keeps the feet where they were when the window grows or shrinks", () => {
    const current = { x: 500, y: 400, width: 160, height: 140 };
    const next = { width: 200, height: 180 };
    const moved = resizeAnchoredAtFeet(current, next);
    expect(moved.x + moved.width / 2).toBe(current.x + current.width / 2);
    expect(moved.y + moved.height).toBe(current.y + current.height);
    expect(moved).toMatchObject(next);
  });
});

describe("isOpaqueAt", () => {
  it("is opaque only above the alpha threshold", () => {
    const pixel = (alpha: number) => () => Uint8ClampedArray.of(0, 0, 0, alpha);
    expect(isOpaqueAt(pixel(255), 1, 1)).toBe(true);
    expect(isOpaqueAt(pixel(5), 1, 1)).toBe(false);
    expect(isOpaqueAt(pixel(0), 1, 1)).toBe(false);
  });
  it("treats an unreadable canvas as solid so the pet is never unreachable", () => {
    expect(
      isOpaqueAt(
        () => {
          throw new Error("tainted");
        },
        1,
        1,
      ),
    ).toBe(true);
  });
});

it("sizes the pet window for the interface size, ignoring an unreadable one", () => {
  const room = { width: 220, height: 300 };
  expect(zoomedRoom(room, 330, 220)).toEqual({ width: 330, height: 450 });
  expect(zoomedRoom(room, 220, 220)).toEqual(room);
  expect(zoomedRoom(room, 220, 0)).toEqual(room);
  expect(zoomedRoom(room, 2200, 220)).toEqual(room);
});
