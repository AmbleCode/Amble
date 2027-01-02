import { requireOptionalNativeModule } from "expo-modules-core";

export interface BackgroundAlertsState {
  backgroundAlerts: boolean;
  liveStatus: boolean;
  /** Android 16 and later. */
  liveStatusSupported: boolean;
  /** False when the person turned Live Updates off for Amble in Android's settings. */
  liveStatusAllowed: boolean;
}

interface AmbleBackgroundAlertsModule {
  addListener(event: "onTurnedOff", listener: () => void): { remove(): void };
  getState(): BackgroundAlertsState;
  setLiveStatus(on: boolean): void;
  start(): Promise<void>;
  stop(): Promise<void>;
  postAlert(
    title: string,
    body: string,
    url: string,
    serverId: string,
    target: string,
    reason: string,
  ): void;
  showStatus(title: string, body: string, url: string, chats: string): void;
  dismissStatus(): void;
}

/** Android only; null elsewhere and in builds made before the module existed. */
export default requireOptionalNativeModule<AmbleBackgroundAlertsModule>("AmbleBackgroundAlerts");
