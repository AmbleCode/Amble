import type { useTranslation } from "react-i18next";
import { useSessionStore } from "@/stores/session-store";
import { botsRoomTranscriptResources } from "@/i18n/resources/bots-room-transcript";

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsRoomTranscriptResources.en;
export const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`botsRoomTranscript.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

/**
 * True when the computer advertises the room transcript to this Owner session (COMPAT
 * botRoomTranscript, ADR-0186). Nothing is drawn on an older host, for a Viewer, or without a
 * connection, so the room looks exactly as it did before.
 */
export function useRoomTranscriptAvailable(serverId: string | null): boolean {
  const supported = useSessionStore(
    (state) =>
      serverId !== null &&
      state.sessions[serverId]?.serverInfo?.features?.botRoomTranscript === true,
  );
  const isOwner = useSessionStore(
    (state) =>
      serverId !== null &&
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  return supported && isOwner;
}

/**
 * True when the computer advertises the shared room to this Owner session (COMPAT botRoom).
 * Older hosts keep the read-only room transcript.
 */
export function useRoomSharedAvailable(serverId: string | null): boolean {
  const supported = useSessionStore(
    (state) =>
      serverId !== null && state.sessions[serverId]?.serverInfo?.features?.botRoom === true,
  );
  const isOwner = useSessionStore(
    (state) =>
      serverId !== null &&
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  return supported && isOwner;
}
