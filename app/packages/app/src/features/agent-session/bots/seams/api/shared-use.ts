// Lending a Bot's apps to other people: declined with organizations, so nothing is lent or asked.
import type { BotSharedUse } from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function getBotSharedUse(
  _organizationId: string,
  _botId: string,
): Promise<BotSharedUse> {
  return { apps: [], pending: [] };
}

export const createSharedUseRequest = declined("Sharing a Bot with other people");
export const approveSharedUseRequest = declined("Sharing a Bot with other people");
export const declineSharedUseRequest = declined("Sharing a Bot with other people");
