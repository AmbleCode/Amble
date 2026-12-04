// How much a Bot tells the person. Per-Bot levels are not offered by hosts yet: every Bot reads as
// telling the person everything, the device's default.
import type { BotNotificationSettings } from "../../upstream/base/mobile/src/api/generated/model";

export async function getBotNotificationSettings(
  _organizationId: string,
  _personId: string,
  botId: string,
): Promise<BotNotificationSettings> {
  return { botId, notify: "all" };
}
