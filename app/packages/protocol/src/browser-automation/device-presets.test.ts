import { describe, expect, test } from "vitest";
import {
  BROWSER_DEVICE_NONE,
  BROWSER_DEVICE_PRESETS,
  findBrowserDevicePreset,
} from "./device-presets.js";
import { BrowserAutomationResizeCommandSchema } from "./rpc-schemas.js";

describe("browser device presets", () => {
  test("ids are unique, never collide with the clear value, and sizes are plausible", () => {
    const ids = BROWSER_DEVICE_PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(BROWSER_DEVICE_NONE);
    for (const preset of BROWSER_DEVICE_PRESETS) {
      expect(preset.width).toBeGreaterThanOrEqual(320);
      expect(preset.height).toBeGreaterThanOrEqual(preset.width);
      expect(preset.deviceScaleFactor).toBeGreaterThanOrEqual(1);
      expect(preset.deviceScaleFactor).toBeLessThanOrEqual(4);
    }
  });

  test("lookup resolves known ids and rejects unknown ones", () => {
    expect(findBrowserDevicePreset("pixel-7")?.platform).toBe("android");
    expect(findBrowserDevicePreset("iphone-14")?.platform).toBe("ios");
    expect(findBrowserDevicePreset("nope")).toBeNull();
    expect(findBrowserDevicePreset(null)).toBeNull();
  });

  test("the size-only resize command keeps its previous strict shape", () => {
    const browserId = "11111111-1111-4111-8111-111111111111";
    expect(
      BrowserAutomationResizeCommandSchema.safeParse({
        command: "resize",
        args: { browserId, width: 800, height: 600 },
      }).success,
    ).toBe(true);
    expect(
      BrowserAutomationResizeCommandSchema.safeParse({
        command: "resize",
        args: { browserId, width: 800, height: 600, device: "iphone-14" },
      }).success,
    ).toBe(false);
  });
});
