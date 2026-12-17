// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/notificationSound.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: split out as the stored pick, with a React hook and Amble's storage key;
// phones keep the same pick in AsyncStorage and tell their computers so push uses it.
import { useSyncExternalStore } from "react";
import { isToneId, type ToneId } from "./tones";

/** `system` leaves the sound to the operating system or browser, as before a tone is picked. */
export type NotificationSoundChoice = "system" | ToneId;

const STORAGE_KEY = "amble-notification-sound-v1";
const listeners = new Set<() => void>();
const isReactNative =
  typeof navigator !== "undefined" && (navigator as { product?: string }).product === "ReactNative";
let nativeValue: NotificationSoundChoice | null = null;
let nativeTouched = false;
let nativeLoad: Promise<void> | null = null;

function notify() {
  for (const listener of listeners) listener();
}

function hydrateNative(): Promise<void> {
  if (!isReactNative) return Promise.resolve();
  nativeLoad ??= import("@react-native-async-storage/async-storage")
    .then(async ({ default: storage }) => {
      const saved = await storage.getItem(STORAGE_KEY);
      if (!nativeTouched) nativeValue = isToneId(saved) ? saved : "system";
      notify();
    })
    .catch(() => {
      if (!nativeTouched) nativeValue = "system";
      notify();
    });
  return nativeLoad;
}

if (isReactNative) void hydrateNative();

export function readNotificationSound(): NotificationSoundChoice {
  if (isReactNative) return nativeValue ?? "system";
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
    return isToneId(saved) ? saved : "system";
  } catch {
    return "system";
  }
}

export function saveNotificationSound(choice: NotificationSoundChoice): void {
  const value: NotificationSoundChoice = isToneId(choice) ? choice : "system";
  if (isReactNative) {
    nativeTouched = true;
    nativeValue = value;
    void import("@react-native-async-storage/async-storage")
      .then(({ default: storage }) =>
        value === "system"
          ? storage.removeItem(STORAGE_KEY)
          : storage.setItem(STORAGE_KEY, value),
      )
      .catch(() => {
        // Storage is unavailable; the pick lasts this run and the system sound plays later.
      });
  } else {
    try {
      if (value === "system") globalThis.localStorage?.removeItem(STORAGE_KEY);
      else globalThis.localStorage?.setItem(STORAGE_KEY, value);
    } catch {
      // Storage is unavailable; the system sound keeps playing.
    }
  }
  notify();
}

/** Resolves once a phone has read its saved pick; desktop and web read synchronously. */
export function waitForNotificationSound(): Promise<void> {
  if (!isReactNative) return Promise.resolve();
  if (nativeValue !== null || nativeLoad === null) return Promise.resolve();
  return nativeLoad;
}

/** Called when the sound changes, so a phone can update its computers' push registrations. */
export function subscribeNotificationSound(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function subscribe(listener: () => void): () => void {
  const stop = subscribeNotificationSound(listener);
  if (!isReactNative) {
    // A pick made in another window of this device.
    globalThis.addEventListener?.("storage", listener);
    return () => {
      stop();
      globalThis.removeEventListener?.("storage", listener);
    };
  }
  return stop;
}

export function useNotificationSound(): NotificationSoundChoice {
  return useSyncExternalStore(subscribe, readNotificationSound, () => "system" as const);
}
