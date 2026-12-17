import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import {
  NOTIFICATION_SOUND_IDS,
  notificationSoundChannelId,
  notificationSoundFile,
} from "@getpaseo/protocol/notification-sound";

/** Android 8+ plays a notification's sound from its channel, so make one channel per tone. */
export async function ensureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== "android") return;
  for (const id of NOTIFICATION_SOUND_IDS) {
    try {
      await Notifications.setNotificationChannelAsync(notificationSoundChannelId(id), {
        name: id === "system" ? "Amble" : `Amble ${id}`,
        importance: Notifications.AndroidImportance.DEFAULT,
        ...(id === "system" ? {} : { sound: notificationSoundFile(id) }),
      });
    } catch (error) {
      console.warn("[notification-sound] Could not prepare the Android channel", id, error);
    }
  }
}
