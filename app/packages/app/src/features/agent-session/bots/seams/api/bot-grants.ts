// What a Bot may use. Grants are host access settings, read with the Bot's Apps screen; until then
// none are listed here.
import type {
  BotAppPage,
  BotGrantPage,
  ListBotAppsParams,
  ListBotGrantsParams,
} from "../../upstream/base/mobile/src/api/generated/model";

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
