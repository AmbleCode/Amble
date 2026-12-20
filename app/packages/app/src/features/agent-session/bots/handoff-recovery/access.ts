import type { useTranslation } from "react-i18next";
import { useSessionStore } from "@/stores/session-store";
import { botsHandoffRecoveryResources } from "@/i18n/resources/bots-handoff-recovery";

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsHandoffRecoveryResources.en;

export type HandoffRecoveryKey = keyof typeof botsHandoffRecoveryResources.en;

export const hx = (t: T, key: HandoffRecoveryKey, values?: Record<string, unknown>) =>
  t(`botsHandoffRecovery.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

/**
 * True when the computer advertises handoff recovery to this Owner session (COMPAT
 * botHandoffRecovery). Nothing is drawn on an older host, for a Viewer, or without a connection.
 */
export function useHandoffRecoveryAvailable(serverId: string | null): boolean {
  const supported = useSessionStore(
    (state) =>
      serverId !== null &&
      state.sessions[serverId]?.serverInfo?.features?.botHandoffRecovery === true,
  );
  const isOwner = useSessionStore(
    (state) =>
      serverId !== null &&
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  return supported && isOwner;
}

export type HandoffRecoveryFailure = "unavailable" | "denied" | "error";

export function classifyHandoffRecoveryError(error: unknown): HandoffRecoveryFailure {
  const message = error instanceof Error ? error.message : "";
  if (message === "BOT_HANDOFF_RECOVERY_UNAVAILABLE") return "unavailable";
  if (message === "BOT_HANDOFF_RECOVERY_DENIED") return "denied";
  return "error";
}

/** Maps a host recovery error code to the short line the Owner sees. */
export function handoffRecoveryErrorKey(error: unknown): HandoffRecoveryKey {
  const message = error instanceof Error ? error.message : "";
  if (message === "BOT_HANDOFF_RECOVERY_STALE") return "errStale";
  if (message === "BOT_HANDOFF_RECOVERY_ACKNOWLEDGE_REQUIRED") return "errAck";
  if (message === "BOT_HANDOFF_RECOVERY_NOT_ALLOWED") return "errNotAllowed";
  if (message === "BOT_HANDOFF_RECOVERY_LIMIT") return "errLimit";
  if (message === "BOT_HANDOFF_RECOVERY_DONE") return "errDone";
  if (message === "BOT_HANDOFF_RECOVERY_STOP_FAILED") return "errStopFailed";
  if (message === "BOT_HANDOFF_RECOVERY_FAILED") return "errFailed";
  return "errGeneric";
}
