import { expect, test } from "vitest";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  StreamVirtualDisplaySelectionSchema,
  StreamVirtualDisplayCapabilitySchema,
  StreamDesktopStatusResponseSchema,
  supportsVirtualDisplaySelection,
} from "./whole-desktop.js";

const preset = { width: 1920, height: 1080, refreshHz: 60 };
const capability = {
  state: "ready" as const,
  modes: [preset],
  maxDisplays: 1 as const,
  customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
};
test.each([
  [320, 568],
  [390, 844],
  [393, 852],
  [768, 1024],
  [1080, 2400],
  [1440, 3200],
  [3840, 2160],
])("custom %sx%s passes bounded protocol and advertised host admission", (width, height) => {
  const mode = { kind: "custom" as const, width, height, refreshHz: 60 as const };
  expect(StreamVirtualDisplaySelectionSchema.parse(mode)).toEqual(mode);
  expect(supportsVirtualDisplaySelection(capability, mode)).toBe(true);
});
test.each([
  [319, 844],
  [390, 199],
  [7681, 500],
  [7680, 7680],
  [390.5, 844],
  [NaN, 844],
])("rejects invalid custom %sx%s", (width, height) => {
  const mode = { kind: "custom" as const, width, height, refreshHz: 60 as const };
  expect(StreamVirtualDisplaySelectionSchema.safeParse(mode).success).toBe(false);
  expect(supportsVirtualDisplaySelection(capability, mode)).toBe(false);
});
test("custom sizes require explicit host support and obey narrower adapter bounds", () => {
  const mode = { kind: "custom" as const, width: 390, height: 844, refreshHz: 60 as const };
  expect(supportsVirtualDisplaySelection({ modes: [preset] }, mode)).toBe(false);
  expect(
    supportsVirtualDisplaySelection(
      { ...capability, customMode: { ...capability.customMode, minWidth: 640 } },
      mode,
    ),
  ).toBe(false);
  expect(
    StreamVirtualDisplayCapabilitySchema.safeParse({
      ...capability,
      customMode: { ...capability.customMode, minHeight: 3000, maxHeight: 2000 },
    }).success,
  ).toBe(false);
});
test("named-mode and automatic shapes keep their existing bounds and gates", () => {
  expect(
    StreamVirtualDisplaySelectionSchema.safeParse({ width: 390, height: 844, refreshHz: 60 })
      .success,
  ).toBe(false);
  expect(StreamVirtualDisplaySelectionSchema.parse(preset)).toEqual(preset);
  expect(supportsVirtualDisplaySelection({ modes: [preset] }, preset)).toBe(true);
  expect(supportsVirtualDisplaySelection({ modes: [] }, { kind: "automatic" })).toBe(false);
  expect(
    supportsVirtualDisplaySelection({ modes: [], automaticMode: true }, { kind: "automatic" }),
  ).toBe(true);
});
test("old status payloads omit custom capability and still parse", () => {
  expect(
    StreamDesktopStatusResponseSchema.parse({
      type: "stream.desktop.status.response",
      payload: {
        requestId: "old",
        availability: {
          available: true,
          protocol: "native",
          reason: null,
          virtualDisplay: { state: "ready", modes: [preset], maxDisplays: 1 },
        },
      },
    }).payload.availability.virtualDisplay,
  ).not.toHaveProperty("customMode");
});
