import { expect, test } from "vitest";
import { devicePlatformFromLabel } from "./device-platform";

test.each([
  ["WORKSTN-7K2Q9D4 (Windows)", "windows"],
  ["Work PC · WIN32", "windows"],
  ["Alex's Android phone", "android"],
  ["Linux workstation", "linux"],
  ["MacBook Air (Ubuntu)", "linux"],
  ["macOS", "apple"],
  ["Mac OS X", "apple"],
  ["iPhone 18 Pro", "apple"],
  ["iPad", "apple"],
  ["MacBook Air", "apple"],
  ["Mac mini", "apple"],
  ["Desktop", null],
  ["Testing Environment", null],
  ["Web browser", null],
  ["Phone", null],
  ["Windows and Linux testing", null],
  ["MacArthur", null],
  ["", null],
])("resolves the name hint for %s without inventing unknown OS data", (label, platform) => {
  expect(devicePlatformFromLabel(label)).toBe(platform);
});
