// Bots published to a team: declined with teams, so there are none.
import type {
  ListTeamBotsParams,
  TeamBotPage,
} from "../../upstream/base/mobile/src/api/generated/model";

export async function listTeamBots(
  _organizationId: string,
  _params?: ListTeamBotsParams,
): Promise<TeamBotPage> {
  return { teamBots: [], nextCursor: null };
}
