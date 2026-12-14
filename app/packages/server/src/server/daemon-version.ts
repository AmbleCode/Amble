// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  PackageVersionResolutionError,
  resolveAmbleVersion,
  resolvePackageVersion,
} from "./package-version.js";

const SERVER_PACKAGE_NAME = "@getpaseo/server";

export class DaemonVersionResolutionError extends PackageVersionResolutionError {}

export function resolveDaemonVersion(
  moduleUrl: string = import.meta.url,
  env: NodeJS.ProcessEnv = process.env,
): string {
  // The bundled daemon ships with Amble Desktop and uses its release identity.
  // Only the desktop launcher sets LYRE_APP_VERSION, so its presence is enough to
  // treat the daemon as desktop-managed even if PASEO_DESKTOP_MANAGED was dropped
  // somewhere in the spawn chain. When running directly from the workspace without
  // Desktop, fall back to Amble's product version file before @getpaseo/server.
  const appVersion = env.LYRE_APP_VERSION?.trim();
  if (appVersion) return appVersion;

  const productVersion = resolveAmbleVersion(moduleUrl);
  if (productVersion) return productVersion;

  return resolveDaemonFoundationVersion(moduleUrl);
}

/** Plugin requirements describe the shipped foundation, not Amble's release label. */
export function resolveDaemonFoundationVersion(moduleUrl: string = import.meta.url): string {
  try {
    return resolvePackageVersion({
      moduleUrl,
      packageName: SERVER_PACKAGE_NAME,
    });
  } catch (error) {
    if (error instanceof PackageVersionResolutionError) {
      throw new DaemonVersionResolutionError({
        moduleUrl,
        packageName: SERVER_PACKAGE_NAME,
      });
    }
    throw error;
  }
}
