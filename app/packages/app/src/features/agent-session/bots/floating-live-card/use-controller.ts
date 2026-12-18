import { useSyncExternalStore } from "react";
import { floatingLiveCardController, type FloatingLiveCardSnapshot } from "./controller";

/** Subscribes React consumers to the single active floating card. */
export function useFloatingLiveCardSnapshot(): FloatingLiveCardSnapshot {
  return useSyncExternalStore(
    floatingLiveCardController.subscribe,
    floatingLiveCardController.getSnapshot,
    floatingLiveCardController.getSnapshot,
  );
}
