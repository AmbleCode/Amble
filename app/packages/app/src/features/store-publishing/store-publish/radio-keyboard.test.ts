import { expect, test, vi } from "vitest";
import {
  nextRadioIndex,
  radioKeyHandler,
  radioKeyToDirection,
  radioTabIndex,
} from "./radio-keyboard";

test("maps the radio navigation keys", () => {
  expect(radioKeyToDirection("ArrowDown")).toBe("next");
  expect(radioKeyToDirection("ArrowRight")).toBe("next");
  expect(radioKeyToDirection("ArrowUp")).toBe("previous");
  expect(radioKeyToDirection("ArrowLeft")).toBe("previous");
  expect(radioKeyToDirection("Home")).toBe("first");
  expect(radioKeyToDirection("End")).toBe("last");
  expect(radioKeyToDirection("Enter")).toBeNull();
  expect(radioKeyToDirection("Tab")).toBeNull();
});

test("wraps the selection and clamps for a missing selection", () => {
  expect(nextRadioIndex(0, 2, "next")).toBe(1);
  expect(nextRadioIndex(1, 2, "next")).toBe(0);
  expect(nextRadioIndex(0, 2, "previous")).toBe(1);
  expect(nextRadioIndex(1, 4, "last")).toBe(3);
  expect(nextRadioIndex(2, 4, "first")).toBe(0);
  expect(nextRadioIndex(-1, 3, "next")).toBe(1);
  expect(nextRadioIndex(9, 3, "next")).toBe(1);
  expect(nextRadioIndex(0, 0, "next")).toBe(-1);
});

test("radioKeyHandler moves the selection, moves focus, and ignores other keys", () => {
  const onSelect = vi.fn();
  const focus = vi.fn();
  const handler = radioKeyHandler({
    keys: ["android", "ios"],
    selectedKey: "android",
    onSelect,
    focus,
  });
  const preventDefault = vi.fn();

  handler({ key: "ArrowRight", preventDefault });
  expect(onSelect).toHaveBeenCalledWith("ios");
  expect(focus).toHaveBeenCalledWith("ios");
  expect(preventDefault).toHaveBeenCalledTimes(1);

  onSelect.mockClear();
  focus.mockClear();
  handler({ key: "Enter" });
  expect(onSelect).not.toHaveBeenCalled();
  expect(focus).not.toHaveBeenCalled();
});

test("only the selected radio is a tab stop", () => {
  expect(radioTabIndex("android", "android")).toBe(0);
  expect(radioTabIndex("android", "ios")).toBe(-1);
  expect(radioTabIndex(null, "android")).toBe(-1);
});
