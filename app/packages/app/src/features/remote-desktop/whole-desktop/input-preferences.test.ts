import { expect, test } from "vitest";
import { createDesktopInputMapper, createGatewayMouseMapper } from "./input-preferences";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

const pointer = (button: "left" | "right" | "middle", down: boolean): StreamInputEvent => ({
  kind: "pointer",
  x: 100,
  y: 200,
  space: "normalized",
  button,
  down,
});

test("swaps both buttons and preserves balanced releases through preference changes", () => {
  const preference = { swapMouseButtons: true, reverseScrolling: false };
  const map = createDesktopInputMapper(() => preference);
  expect(map(pointer("left", true))).toMatchObject({ button: "right", down: true });
  expect(map(pointer("right", true))).toMatchObject({ button: "left", down: true });
  preference.swapMouseButtons = false;
  expect(map(pointer("left", false))).toMatchObject({ button: "right", down: false });
  expect(map(pointer("right", false))).toMatchObject({ button: "left", down: false });
  expect(map(pointer("left", true))).toMatchObject({ button: "left" });
  expect(map(pointer("middle", true))).toMatchObject({ button: "middle" });
  const move: StreamInputEvent = { kind: "pointer", x: 10, y: 20, space: "normalized" };
  expect(map(move)).toBe(move);
});

test("reverses both scroll axes without changing bounds or keyboard input", () => {
  const preference = { swapMouseButtons: false, reverseScrolling: false };
  const map = createDesktopInputMapper(() => preference);
  const scroll: StreamInputEvent = { kind: "scroll", dx: -4, dy: 2 };
  expect(map(scroll)).toBe(scroll);
  preference.reverseScrolling = true;
  expect(map(scroll)).toEqual({ kind: "scroll", dx: 4, dy: -2 });
  expect(map({ kind: "scroll", dx: 0, dy: 1 })).toEqual({ kind: "scroll", dx: 0, dy: -1 });
  const key: StreamInputEvent = { kind: "key", key: "a", down: true };
  expect(map(key)).toBe(key);
});

test("gateway button chords latch their mapping and reverse wheel states", () => {
  const preference = { swapMouseButtons: true, reverseScrolling: true };
  const map = createGatewayMouseMapper(() => preference);
  const state = { x: 50, y: 60, left: true, right: false, middle: false, up: true, down: false };
  expect(map(state)).toEqual({ ...state, left: false, right: true, up: false, down: true });
  preference.swapMouseButtons = false;
  expect(map({ ...state, right: true })).toMatchObject({ left: true, right: true });
  expect(map({ ...state, left: false })).toMatchObject({ left: false, right: false });
  expect(map(state)).toMatchObject({ left: true, right: false });
});

test("a second physical button in a held chord keeps a distinct remote button", () => {
  const preference = { swapMouseButtons: true, reverseScrolling: false };
  const map = createDesktopInputMapper(() => preference);
  expect(map(pointer("left", true))).toMatchObject({ button: "right" });
  preference.swapMouseButtons = false;
  expect(map(pointer("right", true))).toMatchObject({ button: "left" });
  expect(map(pointer("left", false))).toMatchObject({ button: "right" });
  expect(map(pointer("right", false))).toMatchObject({ button: "left" });
  expect(map(pointer("right", true))).toMatchObject({ button: "right" });
});

test("default pointer events preserve an omitted left-button field on press and release", () => {
  const preference = { swapMouseButtons: false, reverseScrolling: false };
  const map = createDesktopInputMapper(() => preference);
  const down: StreamInputEvent = {
    kind: "pointer",
    x: 100,
    y: 200,
    down: true,
    space: "normalized",
  };
  const up: StreamInputEvent = { ...down, down: false };
  expect(map(down)).toBe(down);
  expect(map(up)).toBe(up);
  preference.swapMouseButtons = true;
  expect(map(down)).toEqual({ ...down, button: "right" });
  preference.swapMouseButtons = false;
  expect(map(up)).toEqual({ ...up, button: "right" });
});

test("swaps relative button changes too, and leaves relative motion alone", () => {
  const preference = { swapMouseButtons: true, reverseScrolling: false };
  const map = createDesktopInputMapper(() => preference);
  const relative = (down: boolean, button: "left" | "right"): StreamInputEvent => ({
    kind: "pointer-relative",
    dx: 0,
    dy: 0,
    button,
    down,
  });
  expect(map(relative(true, "left"))).toMatchObject({ button: "right", down: true });
  preference.swapMouseButtons = false;
  expect(map(relative(false, "left"))).toMatchObject({ button: "right", down: false });
  const motion: StreamInputEvent = { kind: "pointer-relative", dx: 3, dy: -4 };
  expect(map(motion)).toBe(motion);
});
