import { lstat, opendir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { createSystemIosSelectionGateway } from "./ios-filesystem.js";
import { listIosSharedSchemes } from "./ios-selection.js";
import { inspectXcodeSchemePlatform } from "./xcode-project-metadata.js";
import type { NativeProjectStructure, NativeProjectTarget } from "./types.js";

const MAX_DIRECTORY_ENTRIES = 4096;
const MAX_ENTRY_NAME_LENGTH = 255;

export class NativeDiscoveryLimitError extends Error {
  readonly code = "NATIVE_DISCOVERY_LIMIT";
  constructor() {
    super("Native project discovery exceeds the supported directory size");
  }
}

async function containedDirectory(rootPath: string, relativePath: string): Promise<string | null> {
  const candidate = path.join(rootPath, relativePath);
  try {
    const metadata = await lstat(candidate);
    if (metadata.isSymbolicLink() || !metadata.isDirectory()) return null;
    const resolved = await realpath(candidate);
    const relative = path.relative(rootPath, resolved);
    if (path.isAbsolute(relative) || relative === ".." || relative.startsWith(`..${path.sep}`)) {
      return null;
    }
    return resolved;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

async function boundedEntries(directory: string): Promise<string[]> {
  const entries: string[] = [];
  let count = 0;
  for await (const entry of await opendir(directory)) {
    // Bound enumeration itself, rather than allocating the whole directory first.
    if (++count > MAX_DIRECTORY_ENTRIES) {
      throw new NativeDiscoveryLimitError();
    }
    if (entry.name.length > MAX_ENTRY_NAME_LENGTH || entry.isSymbolicLink()) continue;
    if (
      (entry.isFile() && /^settings\.gradle(?:\.kts)?$/u.test(entry.name)) ||
      (entry.isDirectory() && /\.(?:xcworkspace|xcodeproj)$/u.test(entry.name))
    )
      entries.push(entry.name);
  }
  return entries;
}

function displayName(projectPath: string): string {
  const name = path.basename(projectPath);
  return (
    name
      .replace(/\.(?:xcworkspace|xcodeproj)$/iu, "")
      .replace(/[\p{Cc}\p{Cf}]/gu, "")
      .slice(0, 80) || "Native app"
  );
}

/**
 * Classify an Xcode container by its shared Debug schemes. A container whose schemes all build
 * for watchOS is a watch app; anything mixed or unreadable stays "ios" so a normal app is never
 * hidden. This reads the same bounded metadata watch selection reads; it runs only when the
 * caller asks for platform detection, and never for a preview's own inventory.
 */
async function applePlatform(
  rootPath: string,
  projectPath: string,
): Promise<"ios" | "watchos"> {
  try {
    const gateway = createSystemIosSelectionGateway(() => true);
    const schemes = await listIosSharedSchemes(gateway, {
      projectRoot: rootPath,
      projectPath,
      configuration: "Debug",
    });
    if (schemes.length === 0) return "ios";
    const families = await Promise.all(
      schemes.map((scheme) => inspectXcodeSchemePlatform(gateway, rootPath, scheme)),
    );
    return families.every((family) => family === "watchos") ? "watchos" : "ios";
  } catch {
    // Unreadable or ambiguous metadata keeps the historical classification.
    return "ios";
  }
}

async function addAppleTargets(
  targets: NativeProjectTarget[],
  directoryPrefix: "" | "ios" | "ios/App",
  entries: readonly string[],
  detection?: { rootPath: string },
): Promise<void> {
  const workspaces = entries.filter((entry) => entry.endsWith(".xcworkspace")).sort();
  const projects = entries.filter((entry) => entry.endsWith(".xcodeproj")).sort();
  const selected = workspaces.length > 0 ? workspaces : projects;
  for (const entry of selected) {
    const projectPath = directoryPrefix ? path.posix.join(directoryPrefix, entry) : entry;
    targets.push({
      platform: detection ? await applePlatform(detection.rootPath, projectPath) : "ios",
      kind: entry.endsWith(".xcworkspace") ? "ios-xcode-workspace" : "ios-xcode-project",
      projectPath,
      displayName: displayName(projectPath),
    });
  }
}

/** Read-only native project discovery. It never evaluates Gradle, Xcode or project scripts. */
export async function inspectNativeProjectStructure(
  directory: string,
  options?: { detectApplePlatforms?: boolean },
): Promise<NativeProjectStructure> {
  const rootPath = await realpath(directory);
  if (!(await stat(rootPath)).isDirectory()) throw new Error("Expected a project directory");

  const targets: NativeProjectTarget[] = [];
  const rootEntries = await boundedEntries(rootPath);
  const rootEntrySet = new Set(rootEntries);
  if (rootEntrySet.has("settings.gradle") || rootEntrySet.has("settings.gradle.kts")) {
    targets.push({
      platform: "android",
      kind: "android-gradle",
      projectPath: ".",
      displayName: displayName(rootPath),
    });
  }
  const detection = options?.detectApplePlatforms ? { rootPath } : undefined;
  await addAppleTargets(targets, "", rootEntries, detection);

  const androidDirectory = await containedDirectory(rootPath, "android");
  if (androidDirectory) {
    const entries = new Set(await boundedEntries(androidDirectory));
    if (entries.has("settings.gradle") || entries.has("settings.gradle.kts")) {
      targets.push({
        platform: "android",
        kind: "android-gradle",
        projectPath: "android",
        displayName: displayName(rootPath),
      });
    }
  }

  const iosDirectory = await containedDirectory(rootPath, "ios");
  if (iosDirectory)
    await addAppleTargets(targets, "ios", await boundedEntries(iosDirectory), detection);

  // Capacitor keeps its Xcode project one level deeper, in ios/App.
  const capacitorDirectory = iosDirectory ? await containedDirectory(rootPath, "ios/App") : null;
  if (capacitorDirectory) {
    await addAppleTargets(
      targets,
      "ios/App",
      await boundedEntries(capacitorDirectory),
      detection,
    );
  }

  return { rootPath, targets };
}
