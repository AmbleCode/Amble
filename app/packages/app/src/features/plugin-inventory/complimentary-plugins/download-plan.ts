import { OFFICIAL_PLUGIN_IDS, type OfficialPluginId } from "../extensions/official-plugins";

/**
 * The plugins the first-run Plugins step offers to install. None ships inside the Amble installer
 * (owner decision 2026-12-02); these two are offered first, both on to start.
 */
export const COMPLIMENTARY_PLUGIN_IDS = OFFICIAL_PLUGIN_IDS;
export type ComplimentaryPluginId = OfficialPluginId;
export type Choices = Record<ComplimentaryPluginId, boolean>;

export type AddonDownloadState =
  | { kind: "idle" }
  | { kind: "installing" }
  | { kind: "installed" }
  | { kind: "failed"; message: string };

/** What Continue does for one offered plugin. */
export interface AddonDownloadDecision {
  id: ComplimentaryPluginId;
  action: "install" | "installed" | "skip";
}

/**
 * Continue installs a chosen plugin only when this computer does not have it. Nothing is decided
 * before Continue, and nothing is ever removed, replaced or turned off here.
 */
export function decideAddonDownloads(input: {
  chosen: Choices;
  installedIds: ReadonlySet<string>;
}): AddonDownloadDecision[] {
  return COMPLIMENTARY_PLUGIN_IDS.map((id): AddonDownloadDecision => {
    if (input.installedIds.has(id)) return { id, action: "installed" };
    return { id, action: input.chosen[id] ? "install" : "skip" };
  });
}
