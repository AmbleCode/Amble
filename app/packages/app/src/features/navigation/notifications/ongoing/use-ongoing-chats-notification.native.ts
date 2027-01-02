import { useEffect } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { isFdroidBuild } from "@/constants/build-profile";
import { selectActivityItems } from "@/features/navigation/activity/badge-source";
import { useSessionStore } from "@/stores/session-store";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import bridge from "../../../../../modules/amble-background-alerts/src/AmbleBackgroundAlertsModule";
import { useBackgroundAlertsState } from "../background/state.native";
import { createOngoingChatsController, type OngoingChatsControllerDeps } from "./controller";
import {
  ONGOING_CHATS_CHANNEL_ID,
  ONGOING_CHATS_NOTIFICATION_ID,
  ongoingChatsNotificationKind,
  selectRunningChats,
} from "./model";

function readFocusedByServer(): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  for (const [serverId, session] of Object.entries(useSessionStore.getState().sessions)) {
    result[serverId] = session?.focusedAgentId ?? null;
  }
  return result;
}

const readChats = () =>
  selectRunningChats(
    selectActivityItems(useSessionStore.getState().sessions),
    readFocusedByServer(),
  );

const chatUrl = (serverId: string, agentId: string) =>
  `amble:/${buildHostAgentDetailRoute(serverId, agentId)}`;

const onError = () => console.warn("[Notifications] Could not update ongoing chats notification");

/** The quiet notification Android 15 and earlier have always had, through expo-notifications. */
const standardDeps: OngoingChatsControllerDeps = {
  readChats,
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
  onError,
};

/** Android 16 and later: the same words, posted natively so they can be a Live Update. */
const liveDeps: OngoingChatsControllerDeps = {
  readChats,
  ensureChannel: async () => {},
  show: async (notification) => {
    const chats = readChats().map(({ serverId, agentId, title }) => ({
      serverId,
      agentId,
      title,
      url: chatUrl(serverId, agentId),
    }));
    bridge?.showStatus(
      notification.title,
      notification.body,
      chatUrl(notification.data.serverId, notification.data.agentId),
      JSON.stringify(chats),
    );
  },
  dismiss: async () => bridge?.dismissStatus(),
  onError,
};

let running: { dispose: () => void } | null = null;

function stop(): void {
  running?.dispose();
  running = null;
}

function start(deps: OngoingChatsControllerDeps): void {
  stop();
  const controller = createOngoingChatsController(deps);
  let previousSessions = useSessionStore.getState().sessions;
  const unsubscribe = useSessionStore.subscribe((state) => {
    if (state.sessions === previousSessions) return;
    previousSessions = state.sessions;
    controller.sync();
  });
  controller.sync();
  running = {
    dispose: () => {
      unsubscribe();
      controller.dispose();
    },
  };
}

/**
 * Keeps one quiet ongoing Android notification while any chat is running so tapping it reopens
 * that chat. With Live status on (Android 16 and later) it is a Live Update instead.
 */
export function useOngoingChatsNotification(): void {
  const liveStatusSupported = useBackgroundAlertsState((state) => state.liveStatusSupported);
  const liveStatus = useBackgroundAlertsState((state) => state.liveStatus);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const kind = ongoingChatsNotificationKind({
      liveStatusSupported,
      liveStatus,
      fdroid: isFdroidBuild,
    });
    // Each kind clears what the other, or an earlier run, may have left up.
    if (kind === "live") {
      void Notifications.dismissNotificationAsync(ONGOING_CHATS_NOTIFICATION_ID).catch(onError);
      start(liveDeps);
    } else {
      bridge?.dismissStatus();
      if (kind === "standard") start(standardDeps);
    }

    return () => {
      // With Background alerts on, the Live status outlives the screen, like the connection.
      if (kind === "live" && useBackgroundAlertsState.getState().backgroundAlerts) return;
      stop();
    };
  }, [liveStatusSupported, liveStatus]);
}
