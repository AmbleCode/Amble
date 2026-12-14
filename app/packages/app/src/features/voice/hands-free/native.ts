import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

export interface AssistantModule {
  setEnabled(enabled: boolean): void;
  /** Milliseconds since the waiting gesture, once; null when there is none. */
  takeRequest(): number | null;
  openAssistantSettings(): void;
  startButtons(): void;
  stopButtons(): void;
  addListener(event: "onRequest", listener: () => void): { remove(): void };
  addListener(event: "onTaps", listener: (event: { count: number }) => void): { remove(): void };
}

/** Android builds only; null on iOS, desktop and web. */
export const assistantModule: AssistantModule | null =
  Platform.OS === "android" ? requireOptionalNativeModule<AssistantModule>("AmbleAssistant") : null;
