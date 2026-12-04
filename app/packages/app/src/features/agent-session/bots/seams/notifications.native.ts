// Whether this phone gets Bots' notifications: the person allowed them. Amble's push service
// registers the phone app-wide; shared screens never register a token themselves.
import * as Notifications from "expo-notifications";

export async function pushTurnedOn(): Promise<boolean> {
  const permission = await Notifications.getPermissionsAsync();
  return permission.status === "granted";
}

/** Push is registered by the app's own push service; this only reports where it stands. */
export async function registerPush(): Promise<boolean> {
  return pushTurnedOn();
}
