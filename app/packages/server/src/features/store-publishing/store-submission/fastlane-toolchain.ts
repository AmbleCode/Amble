/**
 * Resolve the fastlane executable the host will run.
 *
 * The packaged Amble app ships a vendored Ruby + fastlane bundle. When the desktop
 * process points `AMBLE_TOOLCHAIN_DIR` at it, that copy wins over whatever is on
 * `PATH`, so Publish works on a computer with no Ruby at all. A vendored bin wrapper
 * needs its gem home and Ruby on `PATH`, so the resolver returns the environment
 * overlay the caller must pass to every fastlane invocation.
 *
 * Absence is normal: an unpackaged dev daemon, or a build without the payload, falls
 * back to a `fastlane` on `PATH`, which the wizard still offers to install.
 */

export const TOOLCHAIN_DIR_ENV = "AMBLE_TOOLCHAIN_DIR";

export interface FastlaneToolchainEnvironment {
  env: Record<string, string | undefined>;
  exists(path: string): boolean;
  join(...parts: string[]): string;
  hostPlatform: NodeJS.Platform;
}

export interface ResolvedFastlane {
  command: string;
  /** Environment the bundled copy needs; empty when resolving from `PATH`. */
  env: Record<string, string>;
  /** True when this is Amble's vendored copy rather than a `PATH` install. */
  bundled: boolean;
}

export function resolveFastlane(environment: FastlaneToolchainEnvironment): ResolvedFastlane {
  return resolveBundledFastlane(environment) ?? { command: "fastlane", env: {}, bundled: false };
}

function resolveBundledFastlane(
  environment: FastlaneToolchainEnvironment,
): ResolvedFastlane | null {
  const root = environment.env[TOOLCHAIN_DIR_ENV];
  if (!root) return null;
  const isWindows = environment.hostPlatform === "win32";
  const bin = environment.join(root, "bin");
  const command = environment.join(bin, isWindows ? "fastlane.bat" : "fastlane");
  const rubyBin = environment.join(root, "ruby", "bin");
  const ruby = environment.join(rubyBin, isWindows ? "ruby.exe" : "ruby");
  if (!environment.exists(command) || !environment.exists(ruby)) return null;

  const pathKey = isWindows ? "Path" : "PATH";
  const delimiter = isWindows ? ";" : ":";
  const existingPath = environment.env[pathKey] ?? environment.env.PATH ?? "";
  const overlayPath = `${bin}${delimiter}${rubyBin}`;
  return {
    command,
    env: {
      GEM_HOME: environment.join(root, "gems"),
      GEM_PATH: environment.join(root, "gems"),
      [pathKey]: existingPath ? `${overlayPath}${delimiter}${existingPath}` : overlayPath,
      // The vendored tree is read-only: never self-update or phone home.
      FASTLANE_SKIP_UPDATE_CHECK: "1",
      FASTLANE_OPT_OUT_USAGE: "1",
    },
    bundled: true,
  };
}
