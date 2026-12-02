import type { SongBotDesktopRequest } from "@getpaseo/protocol/song-bot-desktop";

/**
 * How long the client waits for one bot-desktop request. Starting a desktop waits on the provider:
 * the control service allows 90 s (`START_TIMEOUT_MS` in the host's desktop-broker-client) before it
 * answers, so the client must wait longer than that or it reports a failure for a desktop that is
 * about to run. Reads are quick.
 */
export const BOT_DESKTOP_START_TIMEOUT_MS = 120_000;
export const BOT_DESKTOP_READ_TIMEOUT_MS = 30_000;

export function botDesktopTimeoutMs(action: SongBotDesktopRequest["action"]): number {
  return action === "ensure" ? BOT_DESKTOP_START_TIMEOUT_MS : BOT_DESKTOP_READ_TIMEOUT_MS;
}
