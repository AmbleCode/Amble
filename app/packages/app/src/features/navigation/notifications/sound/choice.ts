// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/notificationSound.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: split out as the stored pick, with a React hook and Amble's storage key;
// phones keep the same pick in AsyncStorage and tell their computers so push uses it.
import { useCallback, useSyncExternalStore } from "react";
import { isToneId, type ToneId } from "./tones";

/** `system` leaves the sound to the operating system or browser, as before a tone is picked. */
export type NotificationSoundChoice = "system" | ToneId;

const STORAGE_KEY = "amble-notification-sound-v1";
const AGENT_STORAGE_KEY = "amble-notification-sound-agents-v1";
const MAX_AGENT_OVERRIDES = 1000;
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
  nativeLoad ??= (async () => {
    try {
      const { default: storage } = await import("@react-native-async-storage/async-storage");
      const saved = await storage.getItem(STORAGE_KEY);
      if (!nativeTouched) nativeValue = isToneId(saved) ? saved : "system";
    } catch {
      if (!nativeTouched) nativeValue = "system";
    }
    notify();
  })();
  return nativeLoad;
}

if (isReactNative) void hydrateNative();

function isSoundChoice(value: unknown): value is NotificationSoundChoice {
  return value === "system" || isToneId(value);
}

function notify(): void {
  for (const listener of listeners) listener();
}

function readAgentSoundMap(): Record<string, NotificationSoundChoice> {
  try {
    const raw = globalThis.localStorage?.getItem(AGENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const entries = Object.entries(parsed)
      .filter((entry): entry is [string, NotificationSoundChoice] => isSoundChoice(entry[1]))
      .slice(0, MAX_AGENT_OVERRIDES);
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

function agentSoundKey(serverId: string, agentId: string): string {
  return `${serverId}\u0000${agentId}`;
}

export function readAgentNotificationSound(
  serverId: string,
  agentId: string,
): NotificationSoundChoice | undefined {
  return readAgentSoundMap()[agentSoundKey(serverId, agentId)];
}

export function saveAgentNotificationSound(
  serverId: string,
  agentId: string,
  choice: NotificationSoundChoice | undefined,
): void {
  try {
    const map = readAgentSoundMap();
    const key = agentSoundKey(serverId, agentId);
    if (choice === undefined) delete map[key];
    else map[key] = choice;
    const entries = Object.entries(map).slice(-MAX_AGENT_OVERRIDES);
    if (entries.length === 0) globalThis.localStorage?.removeItem(AGENT_STORAGE_KEY);
    else
      globalThis.localStorage?.setItem(
        AGENT_STORAGE_KEY,
        JSON.stringify(Object.fromEntries(entries)),
      );
  } catch {
    // Storage is unavailable; the device sound keeps playing.
  }
  notify();
}

export function useAgentNotificationSound(
  serverId: string,
  agentId: string,
): NotificationSoundChoice | undefined {
  const subscribeAgent = useCallback((listener: () => void) => subscribe(listener), []);
  const getSnapshot = useCallback(
    () => readAgentNotificationSound(serverId, agentId),
    [serverId, agentId],
  );
  return useSyncExternalStore(subscribeAgent, getSnapshot, () => undefined);
}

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
        value === "system" ? storage.removeItem(STORAGE_KEY) : storage.setItem(STORAGE_KEY, value),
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
