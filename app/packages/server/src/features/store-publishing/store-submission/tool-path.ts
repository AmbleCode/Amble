import { posix, win32 } from "node:path";

type PathApi = typeof posix;

function pathApi(platform: NodeJS.Platform): PathApi {
  return platform === "win32" ? win32 : posix;
}

/** The Android SDK root behind a discovered `…/Android/Sdk/platform-tools` entry. */
function androidHomeFromEntries(
  entries: readonly string[],
  platform: NodeJS.Platform,
): string | null {
  const api = pathApi(platform);
  const platformTools = entries.find(
    (entry) => api.basename(api.normalize(entry)) === "platform-tools",
  );
  return platformTools ? api.dirname(platformTools) : null;
}

/** The JDK home behind a discovered `…<jdk>/bin` entry. */
function javaHomeFromEntries(entries: readonly string[], platform: NodeJS.Platform): string | null {
  const api = pathApi(platform);
  const jdkBin = entries.find(
    (entry) =>
      api.basename(api.normalize(entry)) === "bin" && /jdk|jbr|java/i.test(api.dirname(entry)),
  );
  return jdkBin ? api.dirname(jdkBin) : null;
}

export interface ToolPathFileSystem {
  exists(path: string): boolean;
  readDir(path: string): string[];
}

type EnvRecord = Record<string, string | undefined>;

function safeReadDir(fs: ToolPathFileSystem, path: string): string[] {
  try {
    return fs.readDir(path);
  } catch {
    return [];
  }
}

/**
 * Well-known install locations for the tools publishing needs. The daemon's process
 * PATH comes from however it was launched, which may predate a tool install (or omit
 * the user's PATH entirely). Adding these lets the app find a tool the user installed
 * without relaunching from a fresh shell.
 */
export function discoverToolPathEntries(
  fs: ToolPathFileSystem,
  env: EnvRecord,
  platform: NodeJS.Platform = process.platform,
): string[] {
  const entries: string[] = [];
  const add = (path: string | null | undefined): void => {
    if (path && fs.exists(path)) entries.push(path);
  };

  if (platform === "win32") {
    const programFiles = env["ProgramFiles"] ?? "C:\\Program Files";
    const programFilesX86 = env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
    const localAppData = env["LOCALAPPDATA"];
    const userProfile = env["USERPROFILE"];

    for (const name of safeReadDir(fs, "C:\\")) {
      if (/^ruby/i.test(name)) add(win32.join("C:\\", name, "bin"));
    }
    add(userProfile ? win32.join(userProfile, "scoop", "shims") : null);
    for (const root of [
      win32.join(programFiles, "Eclipse Adoptium"),
      win32.join(programFiles, "Microsoft"),
      win32.join(programFiles, "Java"),
      win32.join(programFilesX86, "Java"),
    ]) {
      for (const name of safeReadDir(fs, root)) add(win32.join(root, name, "bin"));
    }
    for (const sdk of [
      env.ANDROID_HOME,
      env.ANDROID_SDK_ROOT,
      localAppData ? win32.join(localAppData, "Android", "Sdk") : null,
    ]) {
      if (!sdk || !fs.exists(sdk)) continue;
      add(win32.join(sdk, "platform-tools"));
      add(win32.join(sdk, "tools", "bin"));
      const cmdlineTools = win32.join(sdk, "cmdline-tools");
      for (const name of safeReadDir(fs, cmdlineTools)) {
        add(win32.join(cmdlineTools, name, "bin"));
      }
    }
    return entries;
  }

  add("/opt/homebrew/bin");
  add("/usr/local/bin");
  const home = env.HOME;
  if (home) {
    add(posix.join(home, ".rbenv", "shims"));
    add(posix.join(home, ".local", "bin"));
    const gemRoot = posix.join(home, ".gem", "ruby");
    for (const version of safeReadDir(fs, gemRoot)) add(posix.join(gemRoot, version, "bin"));
  }
  return entries;
}

/** Existing PATH first (no shadowing), then discovered entries not already present. */
export function enrichToolPath(
  fs: ToolPathFileSystem,
  env: EnvRecord,
  platform: NodeJS.Platform = process.platform,
): string {
  const { delimiter } = pathApi(platform);
  const base = env.PATH ?? env.Path ?? "";
  const existing = base.split(delimiter).filter((part) => part.length > 0);
  const seen = new Set(existing);
  for (const entry of discoverToolPathEntries(fs, env, platform)) {
    if (!seen.has(entry)) {
      existing.push(entry);
      seen.add(entry);
    }
  }
  return existing.join(delimiter);
}

/**
 * A copy of the environment with discovered tool locations on `PATH` and
 * `ANDROID_HOME`/`ANDROID_SDK_ROOT`/`JAVA_HOME` filled in when the launch environment
 * omitted them. `detectAndroidToolchain` reads those variables, so a stale daemon
 * environment must be repaired here, not only on `PATH`.
 */
export function enrichToolEnvironment(
  fs: ToolPathFileSystem,
  env: EnvRecord,
  platform: NodeJS.Platform = process.platform,
): EnvRecord {
  const entries = discoverToolPathEntries(fs, env, platform);
  const next: EnvRecord = { ...env, PATH: enrichToolPath(fs, env, platform) };

  const androidHome =
    env.ANDROID_HOME || env.ANDROID_SDK_ROOT || androidHomeFromEntries(entries, platform);
  if (androidHome) {
    next.ANDROID_HOME = androidHome;
    next.ANDROID_SDK_ROOT = androidHome;
  }
  const javaHome = env.JAVA_HOME || javaHomeFromEntries(entries, platform);
  if (javaHome) next.JAVA_HOME = javaHome;

  return next;
}
