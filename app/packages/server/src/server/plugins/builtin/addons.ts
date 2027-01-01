import { resolveHomeFolder } from "../../home-folder.js";
import { existsSync, readdirSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { valid } from "semver";
import type { DaemonConfigStore } from "../../daemon-config-store.js";
import { PLUGIN_MANIFEST_FILENAMES } from "../manifest-names.js";

/**
 * Add-ons that ship with every install, turned on until the person turns them off. None do:
 * Amble's own extensions do not ship (owner decision 2026-12-02) and Generative UI was removed
 * (owner decision 2026-12-31). The server build compiles the listed ones from app/extensions
 * (scripts/build-bundled-addons.cjs keeps an identical list, and a node test compares them).
 */
export const BUNDLED_ADDON_IDS: readonly string[] = [];

/**
 * Previously bundled, no longer shipped. Teams, Notebooks, Craft Anything and Terminal
 * Appearance are installed from Plugins. amble-context was dropped (owner decision 2026-11-19; it was
 * retired from the catalog on 2026-11-05) and has no download. Amble Design and Video Editor stopped
 * shipping on 2026-12-02 and are downloaded on demand. Their stale bundled entries are migrated.
 */
export const UNBUNDLED_ADDON_IDS: readonly string[] = [
  "amble-context",
  "amble-design",
  "amble-notebooks",
  "amble-teams",
  "craft-anything",
  "terminal-appearance",
  "video-editor",
];

const SHIPPED_ADDON_IDS = new Set(BUNDLED_ADDON_IDS);

/**
 * Teams, Notebooks, Craft Anything, Terminal Appearance and Context (and, until 2026-12-02, Amble
 * Design and Video Editor) used to ship inside the app and were saved as directory entries under the app's add-on folder. After an update that folder no longer
 * holds them, so a saved entry would read "Installed" for a plugin that cannot start and hide the Install
 * button in Plugins. Drop only those dangling entries. An entry pointing anywhere else (an add-on downloaded
 * into the home folder, a developer's own checkout) is untouched, and a plugin's own saved data is not removed.
 * Returns the dropped entries with whether each was turned on, so the caller can offer a reinstall.
 */
export async function dropUnbundledAddonEntries(
  loader: BundledAddonLoader | undefined,
  configStore: DaemonConfigStore,
  logger: { info(fields: object, message: string): void },
): Promise<{ id: string; enabled: boolean }[]> {
  await dropRetiredPluginEntries(configStore, logger);
  if (!loader?.rootDirectory) return [];
  const plugins = configStore.get().plugins ?? {};
  const dangling = UNBUNDLED_ADDON_IDS.filter((id) => {
    const entry = plugins[id];
    return (
      entry?.source === "directory" &&
      isInsideBundledAddonsRoot(entry.path, loader.rootDirectory) &&
      !existsSync(entry.path)
    );
  });
  if (dangling.length === 0) return [];
  const dropped = dangling.map((id) => ({ id, enabled: plugins[id]?.enabled !== false }));
  await configStore.patch((config) => {
    const next = { ...config.plugins };
    for (const id of dangling) delete next[id];
    return { plugins: next };
  });
  logger.info(
    { addons: dangling },
    "Removed saved entries for add-ons that no longer ship with the app; install them from Plugins",
  );
  return dropped;
}

// Where an installed Amble kept its own add-ons: the desktop app's resources, or the server build.
const SHIPPED_GENUI_PATH = /[\\/](?:resources|dist[\\/]server)[\\/]addons[\\/]genui[\\/]?$/iu;

/**
 * COMPAT(retiredGenerativeUi): Generative UI shipped inside 0.2.9 and was removed in 0.2.10, with no
 * download to replace it. Drop the saved entry for the bundled copy (or one whose folder is gone),
 * then its settings and data. A copy the person installed from their own folder is left alone.
 * Remove after 2027-07-01.
 */
export async function removeRetiredGenerativeUi(
  loader: BundledAddonLoader | undefined,
  configStore: DaemonConfigStore,
  settingsDirectory: string | undefined,
  logger: { info(fields: object, message: string): void },
): Promise<void> {
  const entry = configStore.get().plugins?.genui;
  if (entry) {
    const shipped =
      entry.source === "directory" &&
      (!existsSync(entry.path) ||
        SHIPPED_GENUI_PATH.test(entry.path) ||
        (Boolean(loader?.rootDirectory) &&
          isInsideBundledAddonsRoot(entry.path, loader!.rootDirectory)));
    if (!shipped) return;
    await configStore.patch((config) => {
      const next = { ...config.plugins };
      delete next.genui;
      return { plugins: next };
    });
    logger.info({}, "Removed Generative UI, which no longer ships with Amble");
  }
  if (!settingsDirectory) return;
  for (const folder of [
    path.join(settingsDirectory, "genui"),
    path.join(settingsDirectory, "..", "plugin-data", "genui"),
  ]) {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * COMPAT(omniroute): plugins Amble no longer maintains, ships or lists (OmniRoute, removed 2026-11-25,
 * ADR-0246). A saved entry for one would keep loading an old download and register a provider the host
 * no longer knows. Drop the saved entry wherever it points; the plugin's own files and saved data are not
 * removed. Remove after 2027-06-01.
 */
export const RETIRED_PLUGIN_IDS: readonly string[] = ["omniroute"];

async function dropRetiredPluginEntries(
  configStore: DaemonConfigStore,
  logger: { info(fields: object, message: string): void },
): Promise<void> {
  const plugins = configStore.get().plugins ?? {};
  const retired = RETIRED_PLUGIN_IDS.filter((id) => plugins[id] !== undefined);
  if (retired.length === 0) return;
  await configStore.patch((config) => {
    const next = { ...config.plugins };
    for (const id of retired) delete next[id];
    return { plugins: next };
  });
  logger.info(
    { plugins: retired },
    "Removed saved entries for plugins Amble no longer supports; their files and saved data are untouched",
  );
}

const RELEASE_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,40})?$/u;
const RELEASE_FOLDER_SUFFIX = /^-[0-9a-f]{8}$/u;

/**
 * The version of an add-on that the official add-on download installed, read from the folder it
 * gave the add-on: `<home>/addons/<id>-<version>-<8 hex>`. Null for any other path, so only that
 * installer's own folders are ever treated, kept or removed as release installs.
 */
export function releaseInstallVersion(sourcePath: string, home: string, id: string): string | null {
  const resolved = path.resolve(sourcePath);
  if (path.dirname(resolved) !== path.resolve(resolveHomeFolder(home, "addons"))) return null;
  const folder = path.basename(resolved);
  if (!folder.startsWith(`${id}-`)) return null;
  const rest = folder.slice(id.length + 1);
  if (rest.length < 10 || !RELEASE_FOLDER_SUFFIX.test(rest.slice(-9))) return null;
  const version = rest.slice(0, -9);
  return RELEASE_VERSION.test(version) && valid(version) ? version : null;
}

/** The version a bundled add-on's own `package.json` states, or null when it states none. */
export async function bundledAddonVersion(directory: string): Promise<string | null> {
  try {
    const declared = (
      JSON.parse(await readFile(path.join(directory, "package.json"), "utf8")) as {
        version?: unknown;
      }
    ).version;
    return typeof declared === "string" && RELEASE_VERSION.test(declared) && valid(declared)
      ? declared
      : null;
  } catch {
    return null;
  }
}

/** True when two configured paths name the same folder (case-insensitive on Windows). */
export function samePluginPath(left: string, right: string): boolean {
  const normalize = (value: string) =>
    process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  return normalize(left) === normalize(right);
}

export interface BundledAddon {
  id: string;
  directory: string;
}

/**
 * Where the add-ons that ship with the app live: `addons` beside the packaged app resources,
 * or the repository's `extensions` directory in development.
 */
export function resolveBundledAddonsRoot(moduleUrl: string | URL = import.meta.url): string {
  const moduleDir = path.dirname(fileURLToPath(moduleUrl));
  const archiveSegment = `${path.sep}app.asar${path.sep}`;
  const archiveIndex = moduleDir.indexOf(archiveSegment);
  if (archiveIndex !== -1) {
    return path.join(moduleDir.slice(0, archiveIndex), "addons");
  }
  const up = (count: number, name: string) =>
    path.resolve(moduleDir, ...Array<string>(count).fill(".."), name);
  const candidates = [up(3, "addons"), up(6, "extensions"), up(7, "extensions")];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!;
}

/** True when `directory` is an add-on directory inside the bundled add-ons root. */
export function isInsideBundledAddonsRoot(
  directory: string,
  root: string = resolveBundledAddonsRoot(),
): boolean {
  const normalize = (value: string) =>
    process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  const relative = path.relative(normalize(root), normalize(directory));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Add-ons found under the bundled root: one directory per add-on, named by its manifest id. */
export class BundledAddonLoader {
  constructor(
    private readonly root = resolveBundledAddonsRoot(),
    /** `null` lists every directory (tests with fixture add-ons). */
    private readonly allowedIds: ReadonlySet<string> | null = SHIPPED_ADDON_IDS,
  ) {}

  /** The folder the shipped add-ons live in. */
  get rootDirectory(): string {
    return this.root;
  }

  list(): BundledAddon[] {
    if (!existsSync(this.root)) return [];
    return readdirSync(this.root, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() && (this.allowedIds === null || this.allowedIds.has(entry.name)),
      )
      .map((entry) => ({ id: entry.name, directory: path.join(this.root, entry.name) }))
      .filter((addon) =>
        PLUGIN_MANIFEST_FILENAMES.some((name) => existsSync(path.join(addon.directory, name))),
      )
      .sort((left, right) => left.id.localeCompare(right.id));
  }
}
