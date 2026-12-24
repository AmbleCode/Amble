import { execFileSync } from "node:child_process";
import path from "node:path";

type LoginItems = Pick<Electron.App, "getLoginItemSettings" | "setLoginItemSettings">;

/**
 * ADR-0092: the Windows executable moved from "Amble Foundation.exe" to "Amble.exe", and on
 * 2026-11-06 from "Amble.exe" to "Amble.exe". Both older names are accepted until at least
 * 2027-10-27.
 */
export const LEGACY_WINDOWS_EXECUTABLE = "Amble Foundation.exe";
export const PREVIOUS_WINDOWS_EXECUTABLE = "Amble.exe";
/** Every earlier executable name, newest first. */
export const LEGACY_WINDOWS_EXECUTABLES = [
  PREVIOUS_WINDOWS_EXECUTABLE,
  LEGACY_WINDOWS_EXECUTABLE,
] as const;
const CURRENT_WINDOWS_EXECUTABLE = "amble.exe";
/**
 * The Run value name 0.1.8 registered. Electron derives its default value name from the
 * executable's product name, so it changed with the product name (0.1.9 and the Amble builds
 * use "electron.app.Amble", Amble uses "electron.app.Amble"). The legacy lookup must name it
 * explicitly; the default name finds nothing.
 */
export const LEGACY_LOGIN_ITEM_NAME = "electron.app.Amble Studio";

/**
 * Electron names its Windows Run value "electron.app.<product name>" from the executable's
 * version resource, not from app.setName(). Earlier releases registered under their own
 * product name, so a newer build neither reads nor replaces those values: Settings reports
 * "off" while the old value keeps (or, once the executable moved, silently stops) starting
 * the app. 0.1.8 wrote "Amble Studio"; "Amble Foundation" covers the earlier product name; "Amble"
 * is what 0.1.9 and the Amble builds wrote and is no longer the current name.
 */
export const LEGACY_LOGIN_ITEM_VALUE_NAMES = [
  "electron.app.Amble",
  "electron.app.Amble Studio",
  "electron.app.Amble Foundation",
] as const;

const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const APPROVED_KEY =
  "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run";

export interface RunKeyAccess {
  /** The command line stored under the Run value, or null when absent. */
  readRunValue(name: string): string | null;
  /** Task Manager > Startup state for the value; null when it never recorded one. */
  readApproved(name: string): boolean | null;
  /** Remove the Run value and its Task Manager approval record. */
  deleteRunValue(name: string): void;
}

type RegExec = (file: string, args: string[]) => string;

const defaultRegExec: RegExec = (file, args) =>
  execFileSync(file, args, { encoding: "utf8", windowsHide: true, timeout: 10_000 });

function queryValue(
  exec: RegExec,
  key: string,
  name: string,
): { type: string; data: string } | null {
  let output: string;
  try {
    output = exec("reg.exe", ["query", key, "/v", name]);
  } catch {
    // reg.exe exits 1 when the value (or key) does not exist.
    return null;
  }
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s+(.+?)\s{2,}(REG_\w+)\s{2,}(.*?)\s*$/.exec(line);
    if (match && match[1] === name) return { type: match[2], data: match[3] };
  }
  return null;
}

export function createWindowsRunKey(exec: RegExec = defaultRegExec): RunKeyAccess {
  return {
    readRunValue: (name) => queryValue(exec, RUN_KEY, name)?.data ?? null,
    readApproved(name) {
      const value = queryValue(exec, APPROVED_KEY, name);
      const first = value && /^[0-9a-f]{2}/i.exec(value.data);
      if (!first) return null;
      // Explorer stores an even first byte (02/06) for enabled and an odd one (03/07) for disabled.
      return (Number.parseInt(first[0], 16) & 1) === 0;
    },
    deleteRunValue(name) {
      for (const key of [RUN_KEY, APPROVED_KEY]) {
        if (queryValue(exec, key, name)) exec("reg.exe", ["delete", key, "/v", name, "/f"]);
      }
    },
  };
}

export type LegacyLoginItemMigration = "migrated" | "not-needed" | "not-applicable" | "failed";

/**
 * The earlier executables beside an Amble.exe (Amble.exe, then Amble Foundation.exe), or an
 * empty list when this process is not that executable.
 */
export function legacyWindowsExecutablePaths(executablePath: string): string[] {
  const parsed = path.win32.parse(executablePath);
  if (parsed.base.toLowerCase() !== CURRENT_WINDOWS_EXECUTABLE) return [];
  return LEGACY_WINDOWS_EXECUTABLES.map((name) => path.win32.join(parsed.dir, name));
}

/** Split a stored Run command into its executable and arguments. */
export function parseRunCommand(command: string): { executable: string; args: string[] } {
  const trimmed = command.trim();
  const quoted = /^"([^"]*)"\s*(.*)$/.exec(trimmed);
  const [executable, rest] = quoted
    ? [quoted[1], quoted[2]]
    : [trimmed.replace(/\s.*$/, ""), trimmed.replace(/^\S+\s*/, "")];
  return { executable, args: rest.trim() ? rest.trim().split(/\s+/) : [] };
}

function samePath(left: string, right: string): boolean {
  return path.win32.normalize(left).toLowerCase() === path.win32.normalize(right).toLowerCase();
}

/**
 * Carry an EXISTING login item written under an earlier product name over to the value
 * Electron now reads, then remove the stale value so Settings, Task Manager and the
 * uninstaller see one entry. Only values whose command names this installation (this
 * executable, or its pre-rename siblings) are touched; another install's entry is left alone.
 * It never registers a login item that was not already registered, and carries over a
 * disabled state set in Task Manager. Idempotent: the stale value is gone afterwards.
 */
export function migrateLegacyLoginItem({
  platform,
  isPackaged,
  executablePath,
  loginItems,
  runKey = createWindowsRunKey(),
  log,
}: {
  platform: string;
  isPackaged: boolean;
  executablePath: string;
  loginItems: LoginItems;
  runKey?: RunKeyAccess;
  log?: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
}): LegacyLoginItemMigration {
  if (platform !== "win32" || !isPackaged) return "not-applicable";
  const ownPaths = [executablePath, ...legacyWindowsExecutablePaths(executablePath)];
  let migrated = false;
  try {
    for (const name of LEGACY_LOGIN_ITEM_VALUE_NAMES) {
      const command = runKey.readRunValue(name);
      if (command === null) continue;
      const { executable, args } = parseRunCommand(command);
      if (!ownPaths.some((own) => samePath(own, executable))) continue;
      // Quoted for the same reason as commands.ts: the approval lookup parses a command line.
      const options = { path: `"${executablePath}"`, args };
      if (!loginItems.getLoginItemSettings(options).openAtLogin) {
        loginItems.setLoginItemSettings({
          ...options,
          openAtLogin: true,
          enabled: runKey.readApproved(name) !== false,
        });
        if (!loginItems.getLoginItemSettings(options).openAtLogin) {
          throw new Error("login item did not apply");
        }
      }
      // Only after the current value exists, so a failure above never loses the item.
      runKey.deleteRunValue(name);
      migrated = true;
    }
  } catch {
    log?.warn("[open-on-startup] could not migrate the earlier login item");
    return "failed";
  }
  if (migrated) log?.info("[open-on-startup] migrated the earlier login item to the Amble entry");
  return migrated ? "migrated" : "not-needed";
}
