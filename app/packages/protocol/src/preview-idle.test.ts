import { expect, test } from "vitest";
import {
  DEFAULT_PREVIEW_IDLE_SETTINGS,
  PREVIEW_IDLE_MINUTES,
  PreviewIdleSettingsSchema,
  previewIdleTimeoutMs,
} from "./preview-idle.js";

test("matches the requested duration menu and preserves route defaults", () => {
  expect(PREVIEW_IDLE_MINUTES).toEqual([5, 10, 15, 20, 25, 30, 45, 60, 120, 180, 240, 300, 0]);
  expect(DEFAULT_PREVIEW_IDLE_SETTINGS).toEqual({ localMinutes: 0, relayMinutes: 30 });
  expect(previewIdleTimeoutMs("local")).toBeNull();
  expect(previewIdleTimeoutMs("relay")).toBe(1_800_000);
  expect(previewIdleTimeoutMs(null)).toBeNull();
  // The default is a value the released settings shape already accepts.
  expect(PreviewIdleSettingsSchema.parse(DEFAULT_PREVIEW_IDLE_SETTINGS)).toEqual(
    DEFAULT_PREVIEW_IDLE_SETTINGS,
  );
});

test.each(PREVIEW_IDLE_MINUTES)("accepts %i minutes for either route", (minutes) => {
  const settings = PreviewIdleSettingsSchema.parse({
    localMinutes: minutes,
    relayMinutes: minutes,
  });
  expect(previewIdleTimeoutMs("local", settings)).toBe(minutes === 0 ? null : minutes * 60_000);
  expect(previewIdleTimeoutMs("relay", settings)).toBe(minutes === 0 ? null : minutes * 60_000);
});

test.each([-1, 1, 35, 301, 1.5, Infinity, "120", null])(
  "rejects unsupported duration %s",
  (minutes) => {
    expect(
      PreviewIdleSettingsSchema.safeParse({ localMinutes: minutes, relayMinutes: 30 }).success,
    ).toBe(false);
  },
);
