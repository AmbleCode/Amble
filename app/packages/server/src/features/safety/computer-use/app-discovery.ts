import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { MAX_APP_NAME_LENGTH } from "./settings.js";

const MAX_LISTED_APPS = 1000;
const MAX_DEPTH = 3;
const WINDOWS_NOISE = /uninstall|readme|license|release notes|documentation|website|\bhelp\b/i;

export interface AppDiscoveryInput {
  platform?: NodeJS.Platform;
  /** Test seam: directories to scan instead of the platform's standard locations. */
  roots?: string[];
  env?: NodeJS.ProcessEnv;
  homedir?: string;
}

function standardRoots(input: Required<Pick<AppDiscoveryInput, "env" | "homedir">>, p: string) {
  const { env, homedir } = input;
  if (p === "darwin") {
    return [
      "/Applications",
      "/System/Applications",
      "/System/Applications/Utilities",
      path.join(homedir, "Applications"),
    ];
  }
  if (p === "win32") {
    return [env.ProgramData, env.APPDATA]
      .filter((base): base is string => Boolean(base))
      .map((base) => path.join(base, "Microsoft", "Windows", "Start Menu", "Programs"));
  }
  return [];
}

/** The app name an entry stands for, or null when the entry is not an app launcher. */
function appNameOf(platform: NodeJS.Platform, entry: string): string | null {
  // A Linux .desktop file name is an identifier (org.gnome.Calculator), not a display name.
  if (platform !== "darwin" && platform !== "win32") return null;
  const wanted = platform === "darwin" ? ".app" : ".lnk";
  if (!entry.toLowerCase().endsWith(wanted)) return null;
  const name = entry.slice(0, -wanted.length).trim();
  if (!name || name.length > MAX_APP_NAME_LENGTH) return null;
  if (platform === "win32" && WINDOWS_NOISE.test(name)) return null;
  return name;
}

async function walk(
  platform: NodeJS.Platform,
  dir: string,
  depth: number,
  found: Map<string, string>,
): Promise<void> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (found.size >= MAX_LISTED_APPS) return;
    const name = appNameOf(platform, entry.name);
    if (name) {
      const key = name.toLowerCase();
      if (!found.has(key)) found.set(key, name);
      // A macOS bundle is a directory, but never an app container.
      continue;
    }
    if (entry.isDirectory() && depth < MAX_DEPTH) {
      await walk(platform, path.join(dir, entry.name), depth + 1, found);
    }
  }
}

/**
 * Applications installed on this computer, for the owner's browse picker.
 *
 * Names come from launcher files (macOS bundles, Windows Start Menu shortcuts), so they
 * are suggestions: the host compares the name an agent types with the list, and the
 * owner can still edit a name that differs. Linux launchers are not listed yet because their
 * file names are identifiers rather than display names.
 */
export async function discoverInstalledApps(input: AppDiscoveryInput = {}): Promise<string[]> {
  const platform = input.platform ?? process.platform;
  const roots =
    input.roots ??
    standardRoots(
      { env: input.env ?? process.env, homedir: input.homedir ?? os.homedir() },
      platform,
    );
  const found = new Map<string, string>();
  for (const root of roots) await walk(platform, root, 0, found);
  return [...found.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}
