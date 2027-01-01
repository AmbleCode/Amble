import { getDesktopHost } from "@/desktop/host";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import { VSCODIUM_PLUGIN_ID } from "./vscodium-plugin-gate";

/**
 * A plugin that needs a desktop program starts that download as part of its own install, so
 * nothing is left to fetch later. The desktop app keeps its confirmation dialog, pinned source
 * and checksum; asking again when the program is already there does nothing. Phones, browsers and
 * the Mac App Store edition have no such program.
 */
export async function installCompanionApp(
  pluginId: string,
  bridge = getDesktopHost()?.extensions,
): Promise<void> {
  if (pluginId !== VSCODIUM_PLUGIN_ID || !bridge || isMacAppStoreDesktop()) return;
  try {
    await bridge.vscodium({ action: "install" });
  } catch {
    // The plugin is installed either way; its panel offers the download again.
  }
}
