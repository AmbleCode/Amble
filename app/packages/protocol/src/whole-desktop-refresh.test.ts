import { expect, test } from "vitest";
import { z } from "zod";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
  StreamVirtualDisplayCapabilitySchema,
  StreamVirtualDisplayCustomModeSchema,
  supportsVirtualDisplaySelection,
} from "./whole-desktop.js";

const capability = {
  state: "ready" as const,
  modes: [],
  maxDisplays: 1 as const,
  customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
};
const mode = { kind: "custom" as const, width: 1920, height: 1080, refreshHz: 144 };
test("non-60 Hz custom requests need separately negotiated refresh support", () => {
  expect(supportsVirtualDisplaySelection(capability, mode)).toBe(false);
  expect(
    supportsVirtualDisplaySelection(
      { ...capability, customRefreshRate: STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS },
      mode,
    ),
  ).toBe(true);
  expect(supportsVirtualDisplaySelection(capability, { ...mode, refreshHz: 60 })).toBe(true);
  expect(
    supportsVirtualDisplaySelection(
      { ...capability, customRefreshRate: { minHz: 30, maxHz: 120 } },
      mode,
    ),
  ).toBe(false);
});
test.each([0, 29, 241, 60.5, NaN, Infinity])("rejects invalid custom refresh %s", (refreshHz) => {
  expect(StreamVirtualDisplayCustomModeSchema.safeParse({ ...mode, refreshHz }).success).toBe(
    false,
  );
});
test("old strict custom-size status remains parseable and old requests remain unchanged", () => {
  const oldCapability = StreamVirtualDisplayCapabilitySchema.omit({ customRefreshRate: true });
  const oldMode = z
    .object({
      kind: z.literal("custom"),
      width: z.number(),
      height: z.number(),
      refreshHz: z.literal(60),
    })
    .strict();
  const status = { ...capability, customRefreshRate: STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS };
  expect(oldCapability.parse(status)).toEqual(capability);
  expect(oldMode.safeParse(mode).success).toBe(false);
  expect(StreamVirtualDisplayCustomModeSchema.parse({ ...mode, refreshHz: 60 })).toEqual({
    ...mode,
    refreshHz: 60,
  });
});
