// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import * as Notifications from "expo-notifications";
import {
  AGENT_PERMISSION_APPROVE_ACTION_ID,
  AGENT_PERMISSION_DENY_ACTION_ID,
  AGENT_PERMISSION_NOTIFICATION_CATEGORY,
} from "@getpaseo/protocol/agent-attention-notification";
import type { NotificationOpenSource, NotificationTap } from "./source";

function toTap(response: Notifications.NotificationResponse): NotificationTap {
  return {
    id: response.notification.request.identifier,
    data: response.notification.request.content.data,
    actionIdentifier: response.actionIdentifier,
  };
}

/**
 * Registers the permission category so a remote push can offer Approve and Deny buttons.
 * A platform without category support (F-Droid builds) keeps taps on the default open path.
 */
async function registerPermissionCategory(): Promise<void> {
  try {
    await Notifications.setNotificationCategoryAsync(AGENT_PERMISSION_NOTIFICATION_CATEGORY, [
      {
        identifier: AGENT_PERMISSION_APPROVE_ACTION_ID,
        buttonTitle: "Approve",
        options: { opensAppToForeground: false },
      },
      {
        identifier: AGENT_PERMISSION_DENY_ACTION_ID,
        buttonTitle: "Deny",
        options: { isDestructive: true, opensAppToForeground: false },
      },
    ]);
  } catch {
    // Taps still open the agent without the buttons.
  }
}

export function createNotificationOpenSource(): NotificationOpenSource {
  void registerPermissionCategory();
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: false,
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  return {
    subscribe(onTap) {
      const subscription = Notifications.addNotificationResponseReceivedListener((response) =>
        onTap(toTap(response)),
      );
      return () => subscription.remove();
    },
    async takeLaunchTap() {
      const response = await Notifications.getLastNotificationResponseAsync();
      return response ? toTap(response) : null;
    },
    acknowledge() {
      Notifications.clearLastNotificationResponse();
    },
  };
}
