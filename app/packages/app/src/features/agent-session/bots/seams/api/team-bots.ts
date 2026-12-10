// Bots published to a team: declined with teams, so there are none.
import type {
  ListTeamBotsParams,
  TeamBotPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listTeamBots(
  _organizationId: string,
  _params?: ListTeamBotsParams,
): Promise<TeamBotPage> {
  return { teamBots: [], nextCursor: null };
}

export const publishTeamBot = declined("Sharing a Bot with a team");
export const unpublishTeamBot = declined("Sharing a Bot with a team");
export const assignTeamBot = declined("Sharing a Bot with a team");
export const unassignTeamBot = declined("Sharing a Bot with a team");
export const answerTeamBotConsent = declined("Sharing a Bot with a team");
export const clearTeamBotConsents = declined("Sharing a Bot with a team");
