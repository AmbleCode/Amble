// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import * as Notifications from "expo-notifications";
import {
  AGENT_PERMISSION_APPROVE_ACTION_ID,
  AGENT_PERMISSION_DENY_ACTION_ID,
  AGENT_PERMISSION_DENY_CATEGORY,
  AGENT_PERMISSION_NOTIFICATION_CATEGORY,
} from "@getpaseo/protocol/agent-attention-notification";
import { loadPushEncryption, resolveSealedPushTap } from "@/features/navigation/push-encryption";
import type { NotificationOpenSource, NotificationTap } from "./source";

async function toTap(response: Notifications.NotificationResponse): Promise<NotificationTap> {
  const input = {
    data: response.notification.request.content.data,
    actionIdentifier: response.actionIdentifier,
  };
  // An unreadable key ring opens nothing sealed and answers nothing.
  const ring = await loadPushEncryption().catch(() => null);
  const tap = ring ? resolveSealedPushTap(input, ring) : { ...input, actionIdentifier: "" };
  return {
    id: response.notification.request.identifier,
    data: tap.data ?? undefined,
    actionIdentifier: tap.actionIdentifier,
  };
}

/**
 * Registers the permission categories: Approve and Deny, and Deny alone for a sealed push whose
 * preview does not show the request. A platform without category support (F-Droid builds) keeps
 * taps on the default open path.
 */
async function registerPermissionCategory(): Promise<void> {
  const approve = {
    identifier: AGENT_PERMISSION_APPROVE_ACTION_ID,
    buttonTitle: "Approve",
    options: { opensAppToForeground: false },
  };
  const deny = {
    identifier: AGENT_PERMISSION_DENY_ACTION_ID,
    buttonTitle: "Deny",
    options: { isDestructive: true, opensAppToForeground: false },
  };
  try {
    await Notifications.setNotificationCategoryAsync(AGENT_PERMISSION_NOTIFICATION_CATEGORY, [
      approve,
      deny,
    ]);
    await Notifications.setNotificationCategoryAsync(AGENT_PERMISSION_DENY_CATEGORY, [deny]);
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
      const subscription = Notifications.addNotificationResponseReceivedListener(
        (response) => void toTap(response).then(onTap),
      );
      return () => subscription.remove();
    },
    async takeLaunchTap() {
      const response = await Notifications.getLastNotificationResponseAsync();
      return response ? await toTap(response) : null;
    },
    acknowledge() {
      Notifications.clearLastNotificationResponse();
    },
  };
}
