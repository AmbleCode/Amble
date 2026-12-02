import { useEffect, useState } from "react";
import { useSessionStore } from "@/stores/session-store";
import { managedVoiceUsage, managedVoiceDaily, managedVoiceMessage } from "./access";

export function useManagedVoice(serverId: string | null | undefined) {
  const info = useSessionStore((state) => (serverId ? state.sessions[serverId]?.serverInfo : null));
  const [clockVersion, tick] = useState(0);
  const now = Date.now();
  const usage = managedVoiceUsage(info, now);
  const daily = managedVoiceDaily(info, now);
  const expires = daily?.expiresAt ?? usage?.expiresAt;
  const reset = daily?.resetAt ?? usage?.resetAt;
  useEffect(() => {
    if (!expires || !reset) return;
    const deadline = Math.min(Date.parse(expires), Date.parse(reset));
    const timer = setTimeout(
      () => tick((value) => value + 1),
      Math.max(1, Math.min(60_000, deadline - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [expires, reset, clockVersion]);
  return {
    /** True when the host advertises a managed allowance at all. */
    managed: usage !== null || daily !== null,
    usage,
    daily,
    // The finite daily allowance wins when present so a capped paid host is disabled.
    allowed: daily ? daily.allowed : usage?.allowed === true,
    message: managedVoiceMessage(info, now),
  };
}
