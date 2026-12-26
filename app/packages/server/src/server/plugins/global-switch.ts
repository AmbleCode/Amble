import { access } from "node:fs/promises";
import path from "node:path";

import type { DaemonConfigStore } from "../daemon-config-store.js";
import { loadPersistedConfig } from "../persisted-config.js";
import { writePrivateFileAtomicSync } from "../private-files.js";

/**
 * Records that this home has the per-computer plugin switch. It lives beside config.json because
 * that file rejects unknown keys, and an older host must still start after a downgrade.
 */
const MARKER_FILE = "plugin-switch.json";

/**
 * COMPAT(pluginSwitchRestored): added in v0.2.5, remove after 2027-06-07.
 * From v0.1.10 to v0.2.4 hosts saved `pluginsEnabled` and ignored it, so a saved `false` was never
 * in effect there. The first start with the switch turns it back on once, so an update never stops
 * plugins that were running. Every later choice is honoured.
 */
export async function adoptPluginSwitch(
  home: string,
  configStore: DaemonConfigStore,
  logger: { info(fields: object, message: string): void },
): Promise<void> {
  const marker = path.join(home, MARKER_FILE);
  const adopted = await access(marker).then(
    () => true,
    () => false,
  );
  if (adopted) return;
  if (loadPersistedConfig(home).pluginsEnabled === false) {
    await configStore.patch({ pluginsEnabled: true });
    logger.info({}, "Turned plugins on: the saved off value was not in effect before this version");
  }
  writePrivateFileAtomicSync(marker, `${JSON.stringify({ version: 1 })}\n`);
}
