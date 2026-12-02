import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";

/**
 * Bots only browse in Amble's built-in Chromium (owner decision 2026-11-21). The optional "use my
 * real browser profile" path would copy a person's default browser profile and fail outright when
 * that browser is not a supported Chromium, so a Bot's tabs never take it.
 */
export function usesBuiltInBrowserOnly(
  agent: { labels?: Record<string, string> | null } | null | undefined,
): boolean {
  return Boolean(agent?.labels && readSongAgentDescriptor(agent.labels));
}
