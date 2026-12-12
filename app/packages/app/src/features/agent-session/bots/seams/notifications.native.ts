// Whether this phone gets Bots' notifications: the person allowed them. Amble's push service
// registers the phone app-wide; shared screens never register a token themselves.
import * as Notifications from "expo-notifications";
import { ApiError } from "./errors";

export async function pushTurnedOn(): Promise<boolean> {
  const permission = await Notifications.getPermissionsAsync();
  return permission.status === "granted";
}

/**
 * Push is registered by the app's own push service; this only reports where it stands. While the
 * person has not allowed notifications, it says where to allow them, so the switch goes back.
 */
export async function registerPush(): Promise<boolean> {
  if (await pushTurnedOn()) return true;
  throw new ApiError(
    "Allow notifications for Amble in this phone's settings.",
    403,
    "PUSH_NOT_ALLOWED",
  );
}
