import { execFile } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { HOST_APPS_MAX, type HostApp } from "@getpaseo/protocol/host-apps";
import {
  applicationFiles,
  discoveredApp,
  METADATA_MAX_BYTES,
  missingFile,
  readMetadata,
  sortDiscoveredApps,
} from "./discovery-files.js";

const execute = promisify(execFile);
type BundleInfo = Record<string, unknown>;
export interface MacAppsOptions {
  roots?: readonly string[];
  readBundleInfo?: (path: string, signal: AbortSignal) => Promise<BundleInfo | null>;
}

/** plutil handles binary and XML plists without an SDK or loading app code. */
async function readBundleInfo(path: string, signal: AbortSignal): Promise<BundleInfo | null> {
  if (!(await readMetadata(path))) return null;
  try {
    const { stdout } = await execute("/usr/bin/plutil", ["-convert", "json", "-o", "-", path], {
      timeout: 2_000,
      maxBuffer: METADATA_MAX_BYTES,
      signal,
    });
    const info: unknown = JSON.parse(stdout);
    return info && typeof info === "object" && !Array.isArray(info) ? (info as BundleInfo) : null;
  } catch (error) {
    signal.throwIfAborted();
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw error;
    return null; // One broken bundle must not hide the remaining applications.
  }
}

export async function discoverMacApps(
  signal: AbortSignal,
  options: MacAppsOptions = {},
): Promise<HostApp[]> {
  const roots = options.roots ?? [
    join(homedir(), "Applications"),
    "/Applications",
    "/System/Applications",
    "/System/Library/CoreServices/Applications",
  ];
  const readInfo = options.readBundleInfo ?? readBundleInfo;
  const seen = new Set<string>();
  const apps: HostApp[] = [];
  for await (const file of applicationFiles(roots, ".app", signal)) {
    let target: string;
    try {
      target = await realpath(file.path);
      if (!(await stat(target)).isDirectory()) continue;
    } catch (error) {
      if (missingFile(error)) continue;
      throw error;
    }
    if (seen.has(target)) continue;
    seen.add(target);
    const info = await readInfo(join(target, "Contents", "Info.plist"), signal);
    if (!info || (info.CFBundlePackageType && info.CFBundlePackageType !== "APPL")) continue;
    if (info.LSBackgroundOnly === true || info.LSBackgroundOnly === "1") continue;
    const name =
      [info.CFBundleDisplayName, info.CFBundleName].find(
        (value): value is string => typeof value === "string" && value.trim().length > 0,
      ) ?? basename(file.path, ".app");
    const app = discoveredApp(target, name, target);
    if (app) apps.push(app);
    if (apps.length >= HOST_APPS_MAX) break;
  }
  return sortDiscoveredApps(apps);
}
