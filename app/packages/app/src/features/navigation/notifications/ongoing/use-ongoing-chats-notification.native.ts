import { useEffect } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { isFdroidBuild } from "@/constants/build-profile";
import { selectActivityItems } from "@/features/navigation/activity/badge-source";
import { useSessionStore } from "@/stores/session-store";
import { createOngoingChatsController } from "./controller";
import {
  ONGOING_CHATS_CHANNEL_ID,
  ONGOING_CHATS_NOTIFICATION_ID,
  selectRunningChats,
} from "./model";

function readFocusedByServer(): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  for (const [serverId, session] of Object.entries(useSessionStore.getState().sessions)) {
    result[serverId] = session?.focusedAgentId ?? null;
  }
  return result;
}

/**
 * Keeps one quiet ongoing Android notification while any chat is running so tapping it reopens
 * that chat. Uses expo-notifications directly with no ntfy or hosted service.
 */
export function useOngoingChatsNotification(): void {
  const enabled = Platform.OS === "android" && !isFdroidBuild;

  useEffect(() => {
    if (!enabled) return;
    const controller = createOngoingChatsController({
      readChats: () =>
        selectRunningChats(
          selectActivityItems(useSessionStore.getState().sessions),
          readFocusedByServer(),
        ),
      ensureChannel: async () => {
        await Notifications.setNotificationChannelAsync(ONGOING_CHATS_CHANNEL_ID, {
          name: "Chats running",
          importance: Notifications.AndroidImportance.LOW,
          showBadge: false,
          enableVibrate: false,
          sound: null,
        });
      },
      show: async (notification) => {
        await Notifications.scheduleNotificationAsync({
          identifier: ONGOING_CHATS_NOTIFICATION_ID,
          content: {
            title: notification.title,
            body: notification.body,
            data: notification.data,
            sticky: true,
            autoDismiss: false,
          },
          trigger: { channelId: ONGOING_CHATS_CHANNEL_ID },
        });
      },
      dismiss: () => Notifications.dismissNotificationAsync(ONGOING_CHATS_NOTIFICATION_ID),
      onError: () => console.warn("[Notifications] Could not update ongoing chats notification"),
    });

    let previousSessions = useSessionStore.getState().sessions;
    const unsubscribe = useSessionStore.subscribe((state) => {
      if (state.sessions === previousSessions) return;
      previousSessions = state.sessions;
      controller.sync();
    });
    controller.sync();

    return () => {
      unsubscribe();
      controller.dispose();
    };
  }, [enabled]);
}
