import { app } from "electron";
import log from "electron-log/main";
import { resolveCliInstallSourcePath } from "../../../integrations/cli-install/path.js";
import {
  getBundledCliShimPath,
  getCliTargetPath,
} from "../../../integrations/cli-install/paths.js";
import { repairStaleCliInstall } from "./repair.js";

/**
 * Run once at launch: an installed command still naming a build that no longer exists is
 * rewritten for this app. A dev launch with no bundled shim leaves it alone.
 */
export async function refreshStaleCliInstall(): Promise<void> {
  try {
    const shimPath = getBundledCliShimPath();
    const outcome = await repairStaleCliInstall({
      platform: process.platform,
      targetPath: getCliTargetPath(),
      sourcePath:
        process.platform === "win32"
          ? shimPath
          : resolveCliInstallSourcePath({
              platform: process.platform,
              isPackaged: app.isPackaged,
              executablePath: app.getPath("exe"),
              shimPath,
              appImagePath: process.env.APPIMAGE,
            }),
    });
    if (outcome === "repaired") log.info("[integrations] Refreshed a stale CLI command");
    if (outcome === "source-unavailable")
      log.warn("[integrations] Stale CLI command left: bundled CLI is unavailable");
  } catch (error) {
    log.warn("[integrations] CLI command check failed", { error });
  }
}
