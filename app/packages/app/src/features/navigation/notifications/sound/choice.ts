// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/notificationSound.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: split out as the stored pick, with a React hook and Amble's storage key.
import { useCallback, useSyncExternalStore } from "react";
import { isToneId, type ToneId } from "./tones";

/** `system` leaves the sound to the operating system or browser, as before a tone is picked. */
export type NotificationSoundChoice = "system" | ToneId;

const STORAGE_KEY = "amble-notification-sound-v1";
const AGENT_STORAGE_KEY = "amble-notification-sound-agents-v1";
const MAX_AGENT_OVERRIDES = 1000;
const listeners = new Set<() => void>();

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
  notify();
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
