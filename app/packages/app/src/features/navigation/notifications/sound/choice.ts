// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/notificationSound.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: split out as the stored pick, with a React hook and Amble's storage key.
import { useSyncExternalStore } from "react";
import { isToneId, type ToneId } from "./tones";

/** `system` leaves the sound to the operating system or browser, as before a tone is picked. */
export type NotificationSoundChoice = "system" | ToneId;

const STORAGE_KEY = "amble-notification-sound-v1";
const listeners = new Set<() => void>();

export function readNotificationSound(): NotificationSoundChoice {
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
    return isToneId(saved) ? saved : "system";
  } catch {
    return "system";
  }
}

export function saveNotificationSound(choice: NotificationSoundChoice): void {
  try {
    if (choice === "system") globalThis.localStorage?.removeItem(STORAGE_KEY);
    else globalThis.localStorage?.setItem(STORAGE_KEY, choice);
  } catch {
    // Storage is unavailable; the system sound keeps playing.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // A pick made in another window of this device.
  globalThis.addEventListener?.("storage", listener);
  return () => {
    listeners.delete(listener);
    globalThis.removeEventListener?.("storage", listener);
  };
}

export function useNotificationSound(): NotificationSoundChoice {
  return useSyncExternalStore(subscribe, readNotificationSound, () => "system" as const);
}
