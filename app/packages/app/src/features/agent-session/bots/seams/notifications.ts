// Whether this device gets Bots' notifications. Amble registers devices for push app-wide when it
// starts; shared screens only read whether that happened and never register a token themselves.
// Web and desktop are told by the app itself, not push, so there is nothing to turn on here.

export async function pushTurnedOn(): Promise<boolean> {
  return true;
}

/** Push is registered by the app's own push service; this only reports where it stands. */
export async function registerPush(): Promise<boolean> {
  return pushTurnedOn();
}
