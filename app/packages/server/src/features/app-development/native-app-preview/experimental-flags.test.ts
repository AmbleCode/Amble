import { expect, test } from "vitest";
import { watchPreviewEnabled, wearPreviewEnabled } from "./experimental-flags.js";

test("the Apple Watch switch enables only Apple Watch", () => {
  expect(watchPreviewEnabled({ LYRE_NATIVE_WATCH_PREVIEW: "1" })).toBe(true);
  expect(wearPreviewEnabled({})).toBe(false);
  expect(watchPreviewEnabled({})).toBe(true);
  expect(watchPreviewEnabled({ LYRE_NATIVE_WATCH_PREVIEW: "0" })).toBe(false);
});

test("the old shared switch keeps enabling Wear when the new one is absent", () => {
  expect(wearPreviewEnabled({ LYRE_NATIVE_WATCH_PREVIEW: "1" })).toBe(true);
  expect(wearPreviewEnabled({ LYRE_NATIVE_WEAR_PREVIEW: "1" })).toBe(true);
  expect(
    wearPreviewEnabled({ LYRE_NATIVE_WEAR_PREVIEW: "1", LYRE_NATIVE_WATCH_PREVIEW: "0" }),
  ).toBe(true);
  expect(wearPreviewEnabled({})).toBe(false);
});

test("the Wear switch can keep Wear off while Apple Watch stays on", () => {
  expect(
    wearPreviewEnabled({ LYRE_NATIVE_WATCH_PREVIEW: "1", LYRE_NATIVE_WEAR_PREVIEW: "0" }),
  ).toBe(false);
  expect(
    watchPreviewEnabled({ LYRE_NATIVE_WATCH_PREVIEW: "1", LYRE_NATIVE_WEAR_PREVIEW: "0" }),
  ).toBe(true);
});
