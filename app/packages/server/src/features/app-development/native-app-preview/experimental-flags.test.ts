import { expect, test } from "vitest";
import { watchPreviewEnabled, wearPreviewEnabled } from "./experimental-flags.js";

test("both watch previews are on for an install that sets nothing", () => {
  expect(watchPreviewEnabled({})).toBe(true);
  expect(wearPreviewEnabled({})).toBe(true);
});

test("each switch turns off only its own preview", () => {
  expect(watchPreviewEnabled({ LYRE_NATIVE_WATCH_PREVIEW: "0" })).toBe(false);
  expect(wearPreviewEnabled({ LYRE_NATIVE_WATCH_PREVIEW: "0" })).toBe(true);
  expect(wearPreviewEnabled({ LYRE_NATIVE_WEAR_PREVIEW: "0" })).toBe(false);
  expect(watchPreviewEnabled({ LYRE_NATIVE_WEAR_PREVIEW: "0" })).toBe(true);
});
