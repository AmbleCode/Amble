import type { BuiltExtension, ExtensionDownloads, ReleasedExtension } from "../extensions";

/**
 * The add-ons the first-run Plugins step offers to download. None ships inside the Amble installer
 * (owner decision 2026-12-02); these two are offered first, both on to start.
 */
export const COMPLIMENTARY_PLUGIN_IDS = ["amble-design", "video-editor"] as const;
export type ComplimentaryPluginId = (typeof COMPLIMENTARY_PLUGIN_IDS)[number];
export type Choices = Record<ComplimentaryPluginId, boolean>;

export type AddonDownloadState =
  | { kind: "idle" }
  | { kind: "installing" }
  | { kind: "installed" }
  | { kind: "failed"; message: string };

/** What Continue does for one offered add-on. */
export type AddonDownloadDecision =
  | {
      id: ComplimentaryPluginId;
      action: "install";
      entry: BuiltExtension;
      download: ReleasedExtension;
    }
  | { id: ComplimentaryPluginId; action: "installed" | "skip" | "unavailable" };

/**
 * Continue installs a chosen add-on only when this computer does not have it and a verified
 * download is published for the catalogue version (the bundled one, or a newer one the feed
 * offers). Nothing is decided before Continue, and nothing is ever removed or turned off here.
 */
export function decideAddonDownloads(input: {
  chosen: Choices;
  installedIds: ReadonlySet<string>;
  catalog: readonly BuiltExtension[];
  downloads: ExtensionDownloads;
}): AddonDownloadDecision[] {
  return COMPLIMENTARY_PLUGIN_IDS.map((id): AddonDownloadDecision => {
    if (input.installedIds.has(id)) return { id, action: "installed" };
    if (!input.chosen[id]) return { id, action: "skip" };
    const entry = input.catalog.find((candidate) => candidate.id === id);
    const download = input.downloads[id];
    if (!entry || entry.status === "held" || !download) return { id, action: "unavailable" };
    return { id, action: "install", entry, download };
  });
}
