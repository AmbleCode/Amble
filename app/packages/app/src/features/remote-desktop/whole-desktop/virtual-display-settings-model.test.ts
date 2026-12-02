import { expect, test } from "vitest";
import {
  initialDisplayMode,
  selectDisplayMode,
  sameDisplayMode,
} from "./virtual-display-settings-model";

const landscape = { width: 1920, height: 1080, refreshHz: 60 };
const slow = { ...landscape, refreshHz: 30 };
const portrait = { width: 1080, height: 1920, refreshHz: 60 };
const smaller = { width: 1280, height: 720, refreshHz: 60 };
const modes = [landscape, slow, portrait, smaller];

test("seeds measured display settings without selecting a different mode", () => {
  expect(
    initialDisplayMode({ id: "v", label: "Virtual", ...slow, refreshHz: 29.97 }, modes),
  ).toEqual(slow);
  expect(
    initialDisplayMode({ id: "v", label: "Virtual", width: 1600, height: 900 }, modes),
  ).toBeNull();
});
test("orientation keeps equivalent resolution and refresh rate when advertised", () => {
  expect(selectDisplayMode(modes, landscape, { orientation: "portrait" })).toEqual(portrait);
  expect(selectDisplayMode(modes, portrait, { orientation: "landscape" })).toEqual(landscape);
});
test("resolution and refresh edits select an actual host mode", () => {
  expect(selectDisplayMode(modes, landscape, { refreshHz: 30 })).toEqual(slow);
  expect(selectDisplayMode(modes, slow, smaller)).toEqual(smaller);
  expect(selectDisplayMode(modes, landscape, { refreshHz: 120 })).toEqual(landscape);
});
test("an unavailable draft remains distinct from all available modes", () => {
  expect([smaller].some((mode) => sameDisplayMode(mode, landscape))).toBe(false);
});
