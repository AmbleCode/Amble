// Whether this device gets Bots' notifications. Amble registers devices for push app-wide when it
// starts; shared screens only read whether that happened and never register a token themselves.
// Web and desktop get notifications from the app itself, not push.

export async function pushTurnedOn(): Promise<boolean> {
  return false;
}

/** Push is registered by the app's own push service; this only reports where it stands. */
export async function registerPush(): Promise<boolean> {
  return pushTurnedOn();
}
