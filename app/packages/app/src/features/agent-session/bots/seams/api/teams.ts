// Teams are an organization concept Amble declines: the list is empty and nothing can be made.
import type { ListTeamsParams, TeamPage } from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listTeams(
  _organizationId: string,
  _params?: ListTeamsParams,
): Promise<TeamPage> {
  return { teams: [], canCreate: false, nextCursor: null };
}

export const createTeam = declined("Teams");
export const updateTeam = declined("Teams");
export const deleteTeam = declined("Teams");
export const putTeamMember = declined("Teams");
export const removeTeamMember = declined("Teams");
export const replaceTeamModels = declined("Teams");
export const deleteTeamModels = declined("Teams");
