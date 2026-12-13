/**
 * Named device presets for browser emulation. A preset sets the viewport, the device pixel ratio,
 * the mobile and touch flags, and the platform the user agent reports. The user agent itself is
 * never stored here: the desktop host builds it from the Chromium that is actually running, so a
 * preset cannot claim a browser version the host does not have.
 *
 * Ids and sizes match the pane's device-size menu so one menu entry maps to one preset.
 */
export type BrowserDevicePlatform = "ios" | "android";
export type BrowserDeviceFormFactor = "phone" | "tablet";

export interface BrowserDevicePreset {
  id: string;
  name: string;
  width: number;
  height: number;
  deviceScaleFactor: number;
  mobile: boolean;
  touch: boolean;
  platform: BrowserDevicePlatform;
  formFactor: BrowserDeviceFormFactor;
}

export const BROWSER_DEVICE_PRESETS: readonly BrowserDevicePreset[] = [
  touchDevice("iphone-se", "iPhone SE", 375, 667, 2, "ios", "phone"),
  touchDevice("iphone-14", "iPhone 14", 390, 844, 3, "ios", "phone"),
  touchDevice("iphone-14-pro-max", "iPhone 14 Pro Max", 430, 932, 3, "ios", "phone"),
  touchDevice("iphone-16", "iPhone 16", 393, 852, 3, "ios", "phone"),
  touchDevice("iphone-16-pro", "iPhone 16 Pro", 402, 874, 3, "ios", "phone"),
  touchDevice("pixel-7", "Pixel 7", 412, 915, 2.625, "android", "phone"),
  touchDevice("pixel-9", "Pixel 9", 412, 924, 2.625, "android", "phone"),
  touchDevice("galaxy-s20", "Galaxy S20", 360, 800, 3, "android", "phone"),
  touchDevice("ipad-mini", "iPad mini", 768, 1024, 2, "ios", "tablet"),
  touchDevice("ipad-air", "iPad Air", 820, 1180, 2, "ios", "tablet"),
  touchDevice("ipad-pro-11", "iPad Pro 11", 834, 1194, 2, "ios", "tablet"),
  touchDevice("ipad-pro-12", "iPad Pro 12.9", 1024, 1366, 2, "ios", "tablet"),
];

/** The id an agent passes to switch emulation off and return to the host browser's own identity. */
export const BROWSER_DEVICE_NONE = "none";

export function findBrowserDevicePreset(id: string | null | undefined): BrowserDevicePreset | null {
  if (!id) return null;
  return BROWSER_DEVICE_PRESETS.find((preset) => preset.id === id) ?? null;
}

function touchDevice(
  id: string,
  name: string,
  width: number,
  height: number,
  deviceScaleFactor: number,
  platform: BrowserDevicePlatform,
  formFactor: BrowserDeviceFormFactor,
): BrowserDevicePreset {
  return {
    id,
    name,
    width,
    height,
    deviceScaleFactor,
    mobile: true,
    touch: true,
    platform,
    formFactor,
  };
}
