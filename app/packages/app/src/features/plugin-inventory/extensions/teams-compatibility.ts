import { assertPluginProductCompatibility } from "@getpaseo/protocol/plugin-requirements";

export const TEAMS_RELEASE = {
  version: "0.1.0-preview.3",
  range: ">=0.1.6 <0.2.0",
  download:
    "https://github.com/AmbleCode/amble-teams/releases/download/v0.1.0-preview.3/amble-teams-0.1.0-preview.3.zip",
} as const;

export interface TeamsCompatibilityInput {
  clientVersion: string | null;
  hostVersion: string | null;
  hostCapability: boolean;
  owner: boolean;
}

export function supportsTeams(input: TeamsCompatibilityInput): boolean {
  if (!input.owner || !input.hostCapability) return false;
  try {
    for (const productVersion of [input.clientVersion, input.hostVersion]) {
      assertPluginProductCompatibility({
        id: "amble-teams",
        productVersion,
        requirements: { lyre: TEAMS_RELEASE.range },
      });
    }
    return true;
  } catch {
    return false;
  }
}

export function teamsReleaseAvailability(input: TeamsCompatibilityInput): string {
  if (!input.hostVersion || !input.clientVersion)
    return "Connect a computer to check this release's requirements.";
  if (!input.owner) return "Full Access is required to install this extension.";
  if (!input.hostCapability) return "Update the selected computer for Teams support.";
  if (!supportsTeams(input))
    return "This published release does not support this Amble version. A compatible download is pending.";
  return "Available to download";
}
