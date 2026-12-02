import { expect, test } from "vitest";
import { defaultVirtualDisplaySelection, devicePixelResolution } from "./device-resolution";
import { openCustomResolutionModel } from "./custom-resolution-model";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  type StreamVirtualDisplayCapability,
} from "@getpaseo/protocol/whole-desktop";

test("device matching uses physical pixels and preserves orientation", () => {
  expect(devicePixelResolution({ width: 390, height: 844, scale: 3 })).toEqual({
    width: 1170,
    height: 2532,
  });
  expect(devicePixelResolution({ width: 844, height: 390, scale: 3 })).toEqual({
    width: 2532,
    height: 1170,
  });
});
const modes = [
  { width: 1920, height: 1080, refreshHz: 60 },
  { width: 2560, height: 1440, refreshHz: 60 },
];
const capability: StreamVirtualDisplayCapability = {
  state: "ready",
  modes,
  maxDisplays: 1,
  customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
};

test("the default matches the requesting screen in physical pixels before the first preset", () => {
  expect(
    defaultVirtualDisplaySelection(capability, { width: 2048, height: 1152, scale: 1.25 }),
  ).toEqual(modes[1]);
});

test.each([
  [1600, 900, 2, 3200, 1800],
  [390, 844, 3, 1170, 2532],
  [1366, 768, 1, 1366, 768],
])("a supported custom default matches %s by %s at scale %s", (width, height, scale, w, h) => {
  expect(defaultVirtualDisplaySelection(capability, { width, height, scale })).toEqual({
    kind: "custom",
    width: w,
    height: h,
    refreshHz: 60,
  });
});

test("older fixed-mode hosts use the nearest advertised resolution", () => {
  expect(
    defaultVirtualDisplaySelection(
      { ...capability, customMode: undefined },
      {
        width: 3000,
        height: 1800,
        scale: 1,
      },
    ),
  ).toEqual(modes[1]);
});

test("unsupported sizes respect host bounds, pixel limits and automatic-only adapters", () => {
  const screen = { width: 7680, height: 7680, scale: 1 };
  expect(defaultVirtualDisplaySelection(capability, screen)).toEqual(modes[1]);
  expect(defaultVirtualDisplaySelection({ ...capability, automaticMode: true }, screen)).toEqual({
    kind: "automatic",
  });
  expect(
    defaultVirtualDisplaySelection({ ...capability, modes: [], customMode: undefined }, screen),
  ).toBeUndefined();
  expect(
    defaultVirtualDisplaySelection(
      { ...capability, modes: [], customMode: undefined, automaticMode: true },
      screen,
    ),
  ).toEqual({ kind: "automatic" });
  expect(
    defaultVirtualDisplaySelection(
      { ...capability, customMode: { ...STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS, maxWidth: 1920 } },
      { width: 2561, height: 1440, scale: 1 },
    ),
  ).toEqual(modes[1]);
});

test("unavailable device measurements retain the supported host default", () => {
  const screen = { width: 0, height: 0, scale: 1 };
  expect(defaultVirtualDisplaySelection(capability, screen)).toEqual(modes[0]);
  expect(defaultVirtualDisplaySelection({ ...capability, automaticMode: true }, screen)).toEqual({
    kind: "automatic",
  });
});

test("unavailable measurements never fabricate a resolution", () => {
  for (const value of [0, -1, Number.NaN, Infinity])
    expect(devicePixelResolution({ width: value, height: 844, scale: 3 })).toBeNull();
});
test("matching only edits the draft and retains host bounds and actual editing revision", () => {
  const model = openCustomResolutionModel({
    width: 1920,
    height: 1080,
    capability: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  });
  const size = devicePixelResolution({ width: 390, height: 844, scale: 3 })!;
  model.setDimensions(size.width, size.height);
  expect(model.getState()).toMatchObject({ width: "1170", height: "2532", revision: 1 });
  model.setDimensions(7680, 7680);
  expect(model.getSubmission()).toBeNull();
  expect(model.getState().error).toContain("pixels");
});
