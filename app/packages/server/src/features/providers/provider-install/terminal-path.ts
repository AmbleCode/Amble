import { existsSync, realpathSync } from "node:fs";
import path from "node:path";

export interface ManagedToolPathOptions {
  /** The daemon's provider-tools directory. */
  managedDestination: string;
  /** `providers.opencode.command` from the daemon configuration. */
  command: unknown;
  platform?: NodeJS.Platform;
  exists?: (directory: string) => boolean;
  /** Resolves symlinks on POSIX hosts; defaults to the filesystem. */
  resolveRealPath?: (candidate: string) => string;
}

/**
 * PATH directories for the Amble-managed Node.js, npm and OpenCode launcher that the
 * "Install npm and OpenCode?" step placed in private storage. The root is derived
 * only from the configured OpenCode command, using the same containment rule as the
 * managed-install receipt check; any other command yields nothing. Directories that
 * are not present are skipped, so an absent or removed runtime changes nothing.
 */
export function managedToolPathEntries({
  managedDestination,
  command,
  platform = process.platform,
  exists = existsSync,
  resolveRealPath = realpathSync,
}: ManagedToolPathOptions): string[] {
  const direct = entriesWithin({ managedDestination, command, platform, exists });
  if (direct.length || platform === "win32" || !Array.isArray(command)) return direct;
  // The installer stores real paths in the provider command, while the destination is
  // built from the configured home. Where that home sits behind a symlink (Fedora
  // Atomic's /home -> /var/home, a linked home on macOS), compare real paths instead.
  const real = (part: unknown) =>
    typeof part === "string" && path.posix.isAbsolute(part) ? resolveRealPath(part) : part;
  try {
    return entriesWithin({
      managedDestination: real(managedDestination) as string,
      command: command.map(real),
      platform,
      exists,
    });
  } catch {
    return [];
  }
}

function entriesWithin({
  managedDestination,
  command,
  platform,
  exists,
}: Pick<ManagedToolPathOptions, "managedDestination" | "command"> &
  Required<Pick<ManagedToolPathOptions, "platform" | "exists">>): string[] {
  const flavor = platform === "win32" ? path.win32 : path.posix;
  if (!Array.isArray(command) || command.length < 1 || command.length > 2) return [];
  const first = command[0];
  if (
    command.some((part) => typeof part !== "string" || !flavor.isAbsolute(part)) ||
    !flavor.isAbsolute(managedDestination)
  ) {
    return [];
  }
  const relative = flavor.relative(managedDestination, first);
  const [rootName, ...rest] = relative.split(flavor.sep);
  if (
    !rest.length ||
    relative.startsWith("..") ||
    flavor.isAbsolute(relative) ||
    !rootName ||
    !/^opencode-[A-Za-z0-9]{6,}$/.test(rootName)
  ) {
    return [];
  }
  const installRoot = flavor.join(managedDestination, rootName);
  if (
    command.some((part) => {
      const child = flavor.relative(installRoot, part);
      return (
        !child || child === ".." || child.startsWith(`..${flavor.sep}`) || flavor.isAbsolute(child)
      );
    })
  )
    return [];
  // An install made before the rename keeps its toolchain under `.lyre`; new ones use `.amble`.
  for (const folder of [".lyre", ".amble"]) {
    const base = flavor.join(installRoot, folder);
    const directories = [
      // Windows keeps node.exe and npm.cmd at the runtime root; POSIX uses bin/.
      platform === "win32" ? flavor.join(base, "runtime") : flavor.join(base, "runtime", "bin"),
      // npm's bin links, which hold the opencode launcher.
      flavor.join(base, "tools", "node_modules", ".bin"),
    ].filter((directory) => exists(directory));
    if (directories.length > 0) return directories;
  }
  return [];
}
