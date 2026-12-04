// What a Bot may use. Grants are host access settings, read with the Bot's Apps screen; until then
// none are listed here.
import type {
  BotAppPage,
  BotGrantPage,
  ListBotAppsParams,
  ListBotGrantsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listBotGrants(
  _organizationId: string,
  _botId: string,
  _params?: ListBotGrantsParams,
): Promise<BotGrantPage> {
  return { grants: [], nextCursor: null };
}

export async function listBotApps(
  _organizationId: string,
  _botId: string,
  _params?: ListBotAppsParams,
): Promise<BotAppPage> {
  return { apps: [], nextCursor: null };
}

// Giving a Bot an app is a host access setting, changed only in the Bot's own Amble settings, where
// the person sees what it allows. Nothing here grants or takes back access.
export const batchUpdateBotGrants = declined("Giving a Bot apps from this screen");
export const translateBotGrants = declined("Giving a Bot apps from this screen");
export const replayBotGrants = declined("Giving a Bot apps from this screen");
export const replaceBotGrant = declined("Giving a Bot apps from this screen");
export const deleteBotGrant = declined("Giving a Bot apps from this screen");
export const giveBotApp = declined("Giving a Bot apps from this screen");
export const takeBackBotApp = declined("Giving a Bot apps from this screen");
export const approveBotApp = declined("Giving a Bot apps from this screen");
export const replaceAppTeamGrants = declined("Sharing an app with a team");
