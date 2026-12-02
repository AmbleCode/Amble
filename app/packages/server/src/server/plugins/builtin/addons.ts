import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DaemonConfigStore } from "../../daemon-config-store.js";
import { PLUGIN_MANIFEST_FILENAMES } from "../manifest-names.js";

/**
 * Add-ons that ship inside the app (owner decision 2026-11-19). Every other Amble extension is an
 * ordinary plugin: it appears in the Plugins list and installs through add-on download.
 * desktop/scripts/build-bundled-addons.cjs keeps an identical list (a node test compares them).
 */
export const BUNDLED_ADDON_IDS: readonly string[] = ["amble-design", "video-editor"];

/**
 * Previously bundled, no longer shipped. Teams, Notebooks, Craft Anything and Terminal
 * Appearance are installed from Plugins. amble-context was dropped (owner decision 2026-11-19; it was
 * retired from the catalog on 2026-11-05) and has no download. Their stale bundled entries are migrated.
 */
export const UNBUNDLED_ADDON_IDS: readonly string[] = [
  "amble-context",
  "amble-notebooks",
  "amble-teams",
  "craft-anything",
  "terminal-appearance",
];

const SHIPPED_ADDON_IDS = new Set(BUNDLED_ADDON_IDS);

/**
 * Teams, Notebooks, Craft Anything, Terminal Appearance and Context used to ship inside the app
 * and were saved as directory entries under the app's add-on folder. After an update that folder no longer
 * holds them, so a saved entry would read "Installed" for a plugin that cannot start and hide the Install
 * button in Plugins. Drop only those dangling entries. An entry pointing anywhere else (an add-on downloaded
 * into the home folder, a developer's own checkout) is untouched, and a plugin's own saved data is not removed.
 */
export async function dropUnbundledAddonEntries(
  loader: BundledAddonLoader | undefined,
  configStore: DaemonConfigStore,
  logger: { info(fields: object, message: string): void },
): Promise<void> {
  await dropRetiredPluginEntries(configStore, logger);
  if (!loader?.rootDirectory) return;
  const plugins = configStore.get().plugins ?? {};
  const dangling = UNBUNDLED_ADDON_IDS.filter((id) => {
    const entry = plugins[id];
    return (
      entry?.source === "directory" &&
      isInsideBundledAddonsRoot(entry.path, loader.rootDirectory) &&
      !existsSync(entry.path)
    );
  });
  if (dangling.length === 0) return;
  await configStore.patch((config) => {
    const next = { ...config.plugins };
    for (const id of dangling) delete next[id];
    return { plugins: next };
  });
  logger.info(
    { addons: dangling },
    "Removed saved entries for add-ons that no longer ship with the app; install them from Plugins",
  );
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
