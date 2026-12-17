// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/notificationSound.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: wraps Amble's one notification sender and follows its Play sound switch.
import { getDesktopHost } from "@/desktop/host";
import { readAgentNotificationSound, readNotificationSound } from "./choice";
import { playTone } from "./player";

async function canPlayTone(): Promise<boolean> {
  if (getDesktopHost()) {
    // The desktop app's Play sound switch mutes a picked tone too.
    try {
      const { loadDesktopSettings } = await import("@/desktop/settings/desktop-settings");
      return (await loadDesktopSettings()).notifications.playSound;
    } catch {
      return false;
    }
  }
  if (typeof Audio !== "function") return false;
  // A browser blocks audio until the page has been used once; its own sound stays until then.
  return globalThis.navigator?.userActivation?.hasBeenActive !== false;
}

/**
 * Sends a desktop or web notification with this device's picked sound. With a tone picked, the
 * notification goes out silent and Amble plays the tone itself, because Windows, Linux and
 * browsers cannot play an app's own file for it.
 */
export async function withChosenNotificationSound<P extends object>(
  payload: P,
  send: (payload: P & { silent?: boolean }) => Promise<boolean>,
): Promise<boolean> {
  const data = (payload as { data?: Record<string, unknown> }).data;
  const serverId = data?.serverId;
  const agentId = data?.agentId;
  const agentChoice =
    typeof serverId === "string" && typeof agentId === "string"
      ? readAgentNotificationSound(serverId, agentId)
      : undefined;
  const choice = agentChoice ?? readNotificationSound();
  // The pick changes which sound plays, never whether: a silent notification stays silent.
  const silent = (payload as { silent?: boolean }).silent === true;
  if (choice === "system" || silent || !(await canPlayTone())) return send(payload);
  const sent = await send({ ...payload, silent: true });
  if (sent) playTone(choice);
  return sent;
}
