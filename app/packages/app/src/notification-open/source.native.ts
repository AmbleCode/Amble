// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import * as Notifications from "expo-notifications";
import {
  AGENT_PERMISSION_APPROVE_ACTION_ID,
  AGENT_PERMISSION_DENY_ACTION_ID,
  AGENT_PERMISSION_NOTIFICATION_CATEGORY,
  AGENT_REPLY_ACTION_ID,
  AGENT_REPLY_NOTIFICATION_CATEGORY,
} from "@getpaseo/protocol/agent-attention-notification";
import type { NotificationOpenSource, NotificationTap } from "./source";

function toTap(response: Notifications.NotificationResponse): NotificationTap {
  return {
    id: response.notification.request.identifier,
    data: response.notification.request.content.data,
    actionIdentifier: response.actionIdentifier,
    ...(response.userText !== undefined ? { userText: response.userText } : {}),
  };
}

/**
 * Registers the permission and inline reply categories so notifications can offer Approve/Deny
 * and Reply actions without opening Amble. Platforms without category support (F-Droid builds)
 * keep taps on the default open path.
 */
async function registerNotificationCategories(): Promise<void> {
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
  try {
    await Notifications.setNotificationCategoryAsync(AGENT_REPLY_NOTIFICATION_CATEGORY, [
      {
        identifier: AGENT_REPLY_ACTION_ID,
        buttonTitle: "Reply",
        textInput: {
          submitButtonTitle: "Send",
          placeholder: "Reply...",
        },
        options: {
          opensAppToForeground: false,
          isAuthenticationRequired: true,
        },
      },
    ]);
  } catch {
    // Taps still open the agent without the reply input.
  }
}

export function createNotificationOpenSource(): NotificationOpenSource {
  void registerNotificationCategories();
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const isReplyFailure =
        notification.request.content.data?.localReplyFailure === true;
      return {
        shouldShowAlert: isReplyFailure,
        shouldShowBanner: isReplyFailure,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    },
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
