import { expect, test } from "vitest";
import {
  CUSTOM_TEXT_SIZE,
  GUIDED_TEXT_SIZE_PRESETS,
  matchGuidedTextSize,
  resolveGuidedTextSize,
} from "./guided-text-size";

test("each preset round-trips through the stored triple", () => {
  for (const preset of GUIDED_TEXT_SIZE_PRESETS) {
    expect(matchGuidedTextSize(preset)).toBe(preset.value);
    expect(resolveGuidedTextSize(preset.value)).toEqual(preset);
  }
});

test("an off-preset triple reports Custom and is not selectable", () => {
  const custom = { uiBaseFontSize: 10, contentFontSize: 10, codeFontSize: 9 };
  expect(
    GUIDED_TEXT_SIZE_PRESETS.some(
      (preset) =>
        preset.uiBaseFontSize === 10 && preset.contentFontSize === 10 && preset.codeFontSize === 9,
    ),
  ).toBe(false);
  expect(matchGuidedTextSize(custom)).toBe(CUSTOM_TEXT_SIZE);
  expect(resolveGuidedTextSize(CUSTOM_TEXT_SIZE)).toBeNull();
});

test("presets run smallest to largest and resolve unknown values to null", () => {
  const order = GUIDED_TEXT_SIZE_PRESETS.map((preset) => preset.uiBaseFontSize);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(resolveGuidedTextSize("not-a-preset")).toBeNull();
});
