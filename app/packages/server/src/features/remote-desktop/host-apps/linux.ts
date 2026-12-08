import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { HOST_APPS_MAX, type HostApp } from "@getpaseo/protocol/host-apps";
import {
  applicationFiles,
  discoveredApp,
  readMetadata,
  sortDiscoveredApps,
} from "./discovery-files.js";

export interface LinuxAppsOptions {
  roots?: readonly string[];
  env?: NodeJS.ProcessEnv;
  home?: string;
}

export function linuxApplicationRoots(env: NodeJS.ProcessEnv, home: string): string[] {
  const userData =
    env.XDG_DATA_HOME && isAbsolute(env.XDG_DATA_HOME)
      ? env.XDG_DATA_HOME
      : join(home, ".local/share");
  const dataDirs = (env.XDG_DATA_DIRS || "/usr/local/share:/usr/share")
    .split(":")
    .filter(isAbsolute);
  return [
    ...new Set(
      [
        userData,
        ...dataDirs,
        join(home, ".local/share/flatpak/exports/share"),
        "/var/lib/flatpak/exports/share",
        "/var/lib/snapd/desktop",
      ].map((root) => join(root, "applications")),
    ),
  ];
}

function unescapeValue(value: string): string {
  const escapes: Record<string, string> = { s: " ", n: "\n", t: "\t", r: "\r", "\\": "\\" };
  return value.replace(/\\([sntr\\])/g, (_, key: string) => escapes[key]!);
}

/** Read only the primary group; action groups never replace the application's identity. */
export function parseDesktopEntry(raw: string): Map<string, string> {
  const values = new Map<string, string>();
  let main = false;
  for (const line of raw.split(/\r?\n/)) {
    const text = line.trim();
    if (text.startsWith("#")) continue;
    if (text.startsWith("[")) {
      main = text === "[Desktop Entry]";
      continue;
    }
    const separator = text.indexOf("=");
    if (main && separator > 0) {
      const key = text.slice(0, separator).trim();
      if (!values.has(key)) values.set(key, unescapeValue(text.slice(separator + 1)));
    }
  }
  return values;
}

function entryName(entry: Map<string, string>, env: NodeJS.ProcessEnv): string {
  const locale = (env.LC_ALL || env.LC_MESSAGES || env.LANG || "").replace(/\.[^@]+/, "");
  const [region, modifier] = locale.split("@");
  const language = region?.split("_")[0];
  const locales = [
    locale,
    region,
    modifier && language ? `${language}@${modifier}` : null,
    language,
  ];
  for (const candidate of locales) {
    if (candidate && entry.get(`Name[${candidate}]`)) return entry.get(`Name[${candidate}]`)!;
  }
  return entry.get("Name") ?? "";
}

function visibleEntry(entry: Map<string, string>, env: NodeJS.ProcessEnv): boolean {
  if (entry.get("Type") !== "Application" || !entry.get("Name")) return false;
  if (["Hidden", "NoDisplay", "Terminal"].some((key) => entry.get(key) === "true")) return false;
  if (!entry.get("Exec") && entry.get("DBusActivatable") !== "true") return false;
  const only = entry.get("OnlyShowIn")?.split(";");
  const excluded = entry.get("NotShowIn")?.split(";");
  for (const desktop of (env.XDG_CURRENT_DESKTOP ?? "").split(":").filter(Boolean)) {
    if (only?.includes(desktop)) return true;
    if (excluded?.includes(desktop)) return false;
  }
  return !only;
}

async function tryExecutable(value: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const candidates = isAbsolute(value)
    ? [value]
    : (env.PATH ?? "")
        .split(":")
        .filter(isAbsolute)
        .map((root: string) => join(root, value));
  for (const path of candidates) {
    try {
      if (!(await stat(path)).isFile()) continue;
      await access(path, constants.X_OK);
      return true;
    } catch {
      /* Missing/non-executable TryExec entries stay hidden. */
    }
  }
  return false;
}

export async function discoverLinuxApps(
  signal: AbortSignal,
  options: LinuxAppsOptions = {},
): Promise<HostApp[]> {
  const env = options.env ?? process.env;
  const roots = options.roots ?? linuxApplicationRoots(env, options.home ?? homedir());
  const seen = new Set<string>();
  const apps: HostApp[] = [];
  for await (const file of applicationFiles(roots, ".desktop", signal)) {
    const desktopId = file.relativePath.replaceAll("/", "-");
    if (seen.has(desktopId)) continue;
    // A user Hidden=true entry masks the system entry, even when it yields no row.
    seen.add(desktopId);
    const bytes = await readMetadata(file.path);
    if (!bytes) continue;
    const entry = parseDesktopEntry(bytes.toString("utf8"));
    if (!visibleEntry(entry, env)) continue;
    const tryExec = entry.get("TryExec");
    if (tryExec && !(await tryExecutable(tryExec, env))) continue;
    // Keep the launcher identity: Flatpak/Snap apps may share one Exec wrapper.
    // The stream owner matches the saved label to an open window; Exec is never run.
    const app = discoveredApp(desktopId, entryName(entry, env), file.path);
    if (app) apps.push(app);
    if (apps.length >= HOST_APPS_MAX) break;
  }
  return sortDiscoveredApps(apps);
}
