import type { PluginDeviceData } from "@getpaseo/plugin/client";

export const PHONE_DATA_ADDON_ID = "amble-phone-data";

/**
 * The one add-on that may offer phone data gets the app's bridge to it; every other plugin gets
 * nothing. Loaded only then, so a phone without the add-on never loads the code that reads it.
 */
export function pluginDeviceData(installation: {
  id: string;
  serverId: string;
}): PluginDeviceData | undefined {
  if (installation.id !== PHONE_DATA_ADDON_ID) return undefined;
  const { createDeviceData } = require("./device-data") as typeof import("./device-data");
  return createDeviceData(installation.serverId);
}
