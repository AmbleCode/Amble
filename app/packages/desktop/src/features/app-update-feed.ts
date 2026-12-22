// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AppReleaseChannel } from "./app-update-types.js";

/**
 * Selects the release channel on an electron-updater instance.
 *
 * The feed itself is never set here: it comes only from the update configuration
 * that Amble's release build writes into the app.
 */
export function configureAppUpdateFeed(
  updater: { allowPrerelease: boolean; channel: string | null; allowDowngrade: boolean },
  releaseChannel: AppReleaseChannel,
): void {
  const isBeta = releaseChannel === "beta";
  updater.allowPrerelease = isBeta;
  // Setting the channel allows downgrades, so turn them off afterwards.
  updater.channel = isBeta ? "beta" : "latest";
  updater.allowDowngrade = false;
}
