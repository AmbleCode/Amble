import type { PluginListItem } from "@getpaseo/protocol/messages";
import { isNewerPluginVersion, parsePluginVersion } from "./plugin-version";

/**
 * What the selected computer reports about its installed plugins. Browsing the
 * catalogue never depends on it: every state other than "ready" simply omits the
 * per-extension install status.
 */
export type HostPluginsState =
  | { kind: "no-host" }
  | { kind: "loading" }
  | { kind: "offline" }
  | { kind: "unsupported" }
  | { kind: "unavailable" }
  | { kind: "ready"; plugins: ReadonlyMap<string, PluginListItem> };

export type InstalledStatus =
  | { kind: "enabled"; plugin: PluginListItem }
  | { kind: "failed"; plugin: PluginListItem }
  | { kind: "disabled"; plugin: PluginListItem }
  | { kind: "not-installed" }
  | { kind: "unknown" };

/** Catalogue ids equal the packages' manifest ids (checked by check-built-extension-catalog). */
export function resolveInstalledStatus(host: HostPluginsState, id: string): InstalledStatus {
  if (host.kind !== "ready") return { kind: "unknown" };
  const plugin = host.plugins.get(id);
  if (!plugin) return { kind: "not-installed" };
  // A failed worker is reported as failed even when its enabled switch is on.
  if (plugin.status === "failed") return { kind: "failed", plugin };
  if (!plugin.enabled || plugin.status === "disabled") return { kind: "disabled", plugin };
  return { kind: "enabled", plugin };
}

const FOLDER_SUFFIX = /^-[0-9a-f]{8}$/u;

/**
 * The version of an add-on an official download can update: the host's `addonVersion` when it
 * reports one (a bundled add-on's shipped copy, or a release install), else the folder the host
 * gave a release install, `<home>/addons/<id>-<version>-<8 hex>`. Null for any other installation
 * (Git, npm, a local folder), which this catalogue never offers to update.
 */
export function installedAddonVersion(plugin: PluginListItem, id: string): string | null {
  if (plugin.source !== undefined && plugin.source !== "directory") return null;
  // Hosts that report it name the version an official download can update from: a bundled
  // add-on's shipped copy or the host's own release install. Older hosts omit it.
  if (plugin.addonVersion !== undefined)
    return parsePluginVersion(plugin.addonVersion) ? plugin.addonVersion : null;
  const parts = plugin.path.split(/[\\/]+/u).filter(Boolean);
  const folder = parts[parts.length - 1];
  if (!folder || parts[parts.length - 2] !== "addons" || !folder.startsWith(`${id}-`)) return null;
  const rest = folder.slice(id.length + 1);
  if (rest.length < 10 || !FOLDER_SUFFIX.test(rest.slice(-9))) return null;
  const version = rest.slice(0, -9);
  return parsePluginVersion(version) ? version : null;
}

export interface AddonUpdate {
  installedVersion: string;
  version: string;
}

/**
 * An update is available when this computer has the add-on from its release download at a
 * version older than the catalogue's. Nothing installs until the person chooses Update.
 */
export function resolveAddonUpdate(
  status: InstalledStatus,
  id: string,
  catalogueVersion: string,
): AddonUpdate | null {
  if (status.kind !== "enabled" && status.kind !== "disabled" && status.kind !== "failed")
    return null;
  const installedVersion = installedAddonVersion(status.plugin, id);
  if (!installedVersion || !isNewerPluginVersion(catalogueVersion, installedVersion)) return null;
  return { installedVersion, version: catalogueVersion };
}

export function isInstalledStatus(status: InstalledStatus): boolean {
  return status.kind === "enabled" || status.kind === "disabled" || status.kind === "failed";
}

export const INSTALLED_BADGES: Record<
  InstalledStatus["kind"],
  { label: string; variant: "success" | "warning" | "error" | "muted" } | null
> = {
  enabled: { label: "Installed · Enabled", variant: "success" },
  disabled: { label: "Installed · Disabled", variant: "warning" },
  failed: { label: "Installed · Failed to start", variant: "error" },
  "not-installed": { label: "Not installed", variant: "muted" },
  unknown: null,
};

/** One notice for the whole list when the selected computer's state cannot be read. */
export function hostPluginsNotice(host: HostPluginsState): string | null {
  switch (host.kind) {
    case "offline":
      return "This computer is offline, so installed extensions cannot be shown.";
    case "unsupported":
      return "This computer cannot report installed extensions.";
    case "unavailable":
      return "Could not read installed extensions from this computer. Choose Refresh to try again.";
    default:
      return null;
  }
}
