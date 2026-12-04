// Teams are an organization concept Amble declines: the list is empty and nothing can be made.
import type { ListTeamsParams, TeamPage } from "../../upstream/base/mobile/src/api/generated/model";

export async function listTeams(
  _organizationId: string,
  _params?: ListTeamsParams,
): Promise<TeamPage> {
  return { teams: [], canCreate: false, nextCursor: null };
}
