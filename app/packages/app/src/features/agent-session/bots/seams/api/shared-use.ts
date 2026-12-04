// Lending a Bot's apps to other people: declined with organizations, so nothing is lent or asked.
import type { BotSharedUse } from "../../upstream/base/mobile/src/api/generated/model";

export async function getBotSharedUse(
  _organizationId: string,
  _botId: string,
): Promise<BotSharedUse> {
  return { apps: [], pending: [] };
}
