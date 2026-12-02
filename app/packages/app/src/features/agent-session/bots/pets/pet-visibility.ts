import { usePetPrefsStore } from "./pet-prefs-store";

/** Show or hide the floating pet on this device; returns whether it is now shown. */
export function togglePetVisibility(): boolean {
  const next = !usePetPrefsStore.getState().floating;
  usePetPrefsStore.getState().setFloating(next);
  return next;
}
