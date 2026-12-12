// How much a Bot tells the person. Per-Bot levels are not offered by hosts yet: every Bot reads as
// telling the person everything, the device's default.
import type { BotNotificationSettings } from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function getBotNotificationSettings(
  _organizationId: string,
  _personId: string,
  botId: string,
): Promise<BotNotificationSettings> {
  return { botId, notify: "all" };
}

// Per-Bot notification levels wait for hosts to offer them; the person's own notification settings
// live in Amble's settings.
export const updateBotNotificationSettings = declined("Choosing how much one Bot tells you");
export const updateNotificationSettings = declined("Notification settings here");
