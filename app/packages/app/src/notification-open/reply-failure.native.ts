import * as Notifications from "expo-notifications";
import type { ReplyFailureNotice } from "./reply-failure";

/** Posts a local notification when an inline reply could not be delivered. */
export async function notifyReplyFailure(failure: ReplyFailureNotice): Promise<void> {
  try {
    const fallback =
      failure.reason === "offline"
        ? "Could not send reply because the computer is offline."
        : "Could not send reply. Tap to open the chat.";
    const body = failure.detail?.trim() ? failure.detail.trim() : fallback;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Reply not sent",
        body,
        data: {
          serverId: failure.serverId,
          agentId: failure.agentId,
          reason: "error",
          localReplyFailure: true,
        },
      },
      trigger: null,
    });
  } catch {
    console.warn("[Notifications] Could not post reply failure notice");
  }
}
