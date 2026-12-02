import { isDevelopmentBuild, isProfileBuild } from "@/constants/build-profile";
import { isTestTelemetryBuild } from "@/features/verification/test-telemetry";
import { resolveAppVersion } from "@/utils/app-version";

/**
 * Experiments lives on test instances only: development and profile builds and
 * the exact `x.y.z-test[.n]` prereleases. Official builds do not list the page or
 * render it from a deep link. Saved experiment values are retained, so a build
 * that does show the page keeps the person's earlier choices.
 */
export function isExperimentsAvailable(): boolean {
  return isTestTelemetryBuild({
    development: isDevelopmentBuild,
    profile: isProfileBuild,
    appVersion: resolveAppVersion(),
  });
}
