import path from "node:path";
import { managedToolPathEntries, type ManagedToolPathOptions } from "./terminal-path.js";

const DESTINATION_NAME = "provider-tools";

export interface TerminalToolPathOptions extends Omit<
  ManagedToolPathOptions,
  "managedDestination"
> {
  /** The daemon home; its `provider-tools` directory is the first candidate root. */
  paseoHome: string;
}

/**
 * The `provider-tools` directory that actually holds the configured OpenCode command.
 * The desktop installer writes under the app's user-data directory (for example
 * `%APPDATA%\Amble Foundation\provider-tools`), while the daemon home is a different
 * directory, so the destination derived from the home cannot be assumed to be the
 * install root. Only a `provider-tools/<provider>-<id>` shape is recognised; the
 * caller's containment checks still apply to whatever is returned.
 */
export function installedDestinationOf(
  command: unknown,
  platform: NodeJS.Platform = process.platform,
  provider = "opencode",
): string | undefined {
  const installRoot = new RegExp(`^${provider}-[A-Za-z0-9]{6,}$`);
  const flavor = platform === "win32" ? path.win32 : path.posix;
  if (!Array.isArray(command) || typeof command[0] !== "string") return undefined;
  const first = flavor.normalize(command[0]);
  if (!flavor.isAbsolute(first)) return undefined;
  const { root } = flavor.parse(first);
  const segments = first.slice(root.length).split(flavor.sep);
  const named = (segment: string) =>
    platform === "win32"
      ? segment.toLowerCase() === DESTINATION_NAME
      : segment === DESTINATION_NAME;
  for (let index = 1; index < segments.length - 1; index += 1) {
    if (named(segments[index - 1]) && installRoot.test(segments[index])) {
      return flavor.join(root, ...segments.slice(0, index));
    }
  }
  return undefined;
}

/**
 * Terminal PATH entries for the managed tools, wherever they were installed. The
 * home-based destination is consulted first, then the destination the configured
 * command actually lives in; entries are de-duplicated in that order. Nothing is
 * installed, moved or widened: the same containment and existence rules apply.
 */
export function managedTerminalToolPathEntries({
  paseoHome,
  command,
  platform = process.platform,
  ...options
}: TerminalToolPathOptions): string[] {
  const flavor = platform === "win32" ? path.win32 : path.posix;
  const destinations = [
    flavor.join(paseoHome, DESTINATION_NAME),
    installedDestinationOf(command, platform),
  ];
  const seen = new Set<string>();
  const entries: string[] = [];
  for (const managedDestination of destinations) {
    if (!managedDestination) continue;
    for (const entry of managedToolPathEntries({
      managedDestination,
      command,
      platform,
      ...options,
    })) {
      const key = platform === "win32" ? entry.toLowerCase() : entry;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push(entry);
    }
  }
  return entries;
}
