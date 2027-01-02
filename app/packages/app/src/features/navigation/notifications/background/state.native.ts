import { PermissionsAndroid, Platform } from "react-native";
import { create } from "zustand";
import bridge, {
  type BackgroundAlertsState,
} from "../../../../../modules/amble-background-alerts/src/AmbleBackgroundAlertsModule";

const UNAVAILABLE: BackgroundAlertsState = {
  backgroundAlerts: false,
  liveStatus: false,
  liveStatusSupported: false,
  liveStatusAllowed: false,
};

/** The two Android switches. The native side stores them, so its own code can read them. */
export const useBackgroundAlertsState = create<BackgroundAlertsState>(() =>
  bridge ? bridge.getState() : UNAVAILABLE,
);

export const backgroundAlertsAvailable = bridge !== null;

export function refreshBackgroundAlertsState(): void {
  if (bridge) useBackgroundAlertsState.setState(bridge.getState());
}

bridge?.addListener("onTurnedOff", () => {
  void bridge?.stop().then(refreshBackgroundAlertsState);
});

/** Android 13 and later show nothing, the connection's own notification included, without this. */
async function requestNotificationPermission(): Promise<boolean> {
  if (Number(Platform.Version) < 33) return true;
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

/** Restarts the connection for a switch that is already on, without asking for anything. */
export async function startBackgroundConnection(): Promise<void> {
  await bridge?.start();
}

export async function setBackgroundAlerts(on: boolean): Promise<void> {
  if (!bridge) return;
  if (on) {
    if (!(await requestNotificationPermission())) return;
    await bridge.start();
  } else {
    await bridge.stop();
  }
  refreshBackgroundAlertsState();
}

export async function setLiveStatus(on: boolean): Promise<void> {
  // An F-Droid build has not asked for notifications before this.
  if (on) await requestNotificationPermission();
  bridge?.setLiveStatus(on);
  refreshBackgroundAlertsState();
}
