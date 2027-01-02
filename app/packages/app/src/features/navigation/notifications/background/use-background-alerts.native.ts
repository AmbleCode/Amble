import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { startAlertDelivery, stopAlertDelivery } from "./delivery.native";
import {
  refreshBackgroundAlertsState,
  startBackgroundConnection,
  useBackgroundAlertsState,
} from "./state.native";

/** Starts or stops the background connection as the switch changes. */
export function useBackgroundAlerts(): void {
  const enabled = useBackgroundAlertsState((state) => state.backgroundAlerts);

  useEffect(() => {
    if (Platform.OS !== "android" || !enabled) {
      stopAlertDelivery();
      return;
    }
    startAlertDelivery();
  }, [enabled]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    // Android only lets the service start while the app is on screen, and may have ended it.
    const ensureRunning = (state: string) => {
      if (state !== "active") return;
      refreshBackgroundAlertsState();
      if (useBackgroundAlertsState.getState().backgroundAlerts) {
        void startBackgroundConnection().catch((error) =>
          console.warn("[BackgroundAlerts] Could not start the background connection", error),
        );
      }
    };
    ensureRunning(AppState.currentState);
    const subscription = AppState.addEventListener("change", ensureRunning);
    return () => subscription.remove();
  }, []);
}
