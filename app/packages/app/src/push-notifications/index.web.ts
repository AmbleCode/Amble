// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { startBrowserPush, stopBrowserPush } from "./internal/browser-push";
import type { RevokePushNotificationsInput, StartPushNotificationsInput } from "./internal/types";

export function startPushNotifications(input: StartPushNotificationsInput): () => void {
  return startBrowserPush(input);
}

export async function revokePushNotifications(input: RevokePushNotificationsInput): Promise<void> {
  await stopBrowserPush(input).catch((error: unknown) => {
    console.warn("[PushNotifications] Failed to remove the browser subscription", error);
  });
}
