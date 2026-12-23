import type { WakeConnectPhase } from "./wake-connect";

/** Short status for one wake phase, in the person's language. */
export function wakePhaseText(phase: WakeConnectPhase, t: (key: string) => string): string | null {
  switch (phase.kind) {
    case "waking":
      return t("remoteDesktopSession.wake.waking");
    case "waiting":
      return t("remoteDesktopSession.wake.waiting");
    case "connected":
      return t("remoteDesktopSession.wake.connected");
    case "timed-out":
      return t("remoteDesktopSession.wake.timedOut");
    case "denied":
      return t(`remoteDesktopSession.wake.denied.${phase.code}`);
    default:
      return null;
  }
}
