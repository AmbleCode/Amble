// Adapted from Pairlet (MIT), https://github.com/heypandax/pairlet at 60c1b87,
// Copyright (c) 2026 cc-pocket authors. Licence: legal/licenses/pairlet-60c1b87-MIT.txt.
import * as Notifications from "expo-notifications";
import { staleChatNotificationIds, type ChatTarget } from "./model";

/** Removes the chat's stale alerts from the phone. Best effort: it never fails the caller. */
export async function dismissChatNotifications(chat: ChatTarget): Promise<void> {
  try {
    const delivered = await Notifications.getPresentedNotificationsAsync();
    const stale = staleChatNotificationIds(
      delivered.map(({ request }) => ({ id: request.identifier, data: request.content.data })),
      chat,
    );
    await Promise.all(stale.map((id) => Notifications.dismissNotificationAsync(id)));
  } catch {
    console.warn("[Notifications] Could not clear a chat's delivered notifications");
  }
}
