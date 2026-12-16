import { useEffect, useState } from "react";
import { useSessionStore } from "@/stores/session-store";
import { managedVoiceUsage, managedVoiceMessage } from "./access";

export function useManagedVoice(serverId: string | null | undefined) {
  const info = useSessionStore((state) => (serverId ? state.sessions[serverId]?.serverInfo : null));
  const [clockVersion, tick] = useState(0);
  const now = Date.now();
  const usage = managedVoiceUsage(info, now);
  const expires = usage?.expiresAt;
  const reset = usage?.resetAt;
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
    /** True when the computer advertises a voice allowance at all. */
    managed: usage !== null,
    usage,
    allowed: usage?.allowed === true,
    message: managedVoiceMessage(info, now),
  };
}
