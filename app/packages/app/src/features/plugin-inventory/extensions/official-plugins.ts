/**
 * Amble plugins that live in their own repositories and install through the one Plugins list,
 * as `amble/<id>`. A computer that predates the listing resolves the same name to the release
 * download it used before, so both installs use this one request.
 */
export const OFFICIAL_PLUGIN_IDS = ["amble-design", "video-editor"] as const;
export type OfficialPluginId = (typeof OFFICIAL_PLUGIN_IDS)[number];

export function isOfficialPlugin(id: string): id is OfficialPluginId {
  return (OFFICIAL_PLUGIN_IDS as readonly string[]).includes(id);
}

export function officialPluginSource(id: OfficialPluginId): string {
  return `amble/${id}`;
}
