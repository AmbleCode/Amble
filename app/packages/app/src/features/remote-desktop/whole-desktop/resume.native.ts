import { useNativeDesktopSessions } from "./native-session-store";

/** Navigation only: the retained owner keeps its source, consent and expiry. */
export function resumeNativeDesktopSession(serverId: string): boolean {
  const state = useNativeDesktopSessions.getState();
  if (!state.byHost[serverId]) return false;
  state.show(serverId);
  return true;
}
