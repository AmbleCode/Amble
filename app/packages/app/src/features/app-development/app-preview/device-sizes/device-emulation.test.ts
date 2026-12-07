import { describe, expect, test } from "vitest";
import { BROWSER_DEVICE_PRESETS } from "@getpaseo/protocol/browser-automation/device-presets";
import { DEVICE_SIZE_PRESETS } from "./catalog";

describe("device emulation presets", () => {
  test("each emulated device is a menu entry with the same name and size", () => {
    for (const device of BROWSER_DEVICE_PRESETS) {
      const entry = DEVICE_SIZE_PRESETS.find((preset) => preset.id === device.id);
      expect(entry, `${device.id} missing from the device size menu`).toBeDefined();
      expect(entry?.width).toBe(device.width);
      expect(entry?.height).toBe(device.height);
    }
  });
});
