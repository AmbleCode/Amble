import { useCallback, useEffect, useRef, useState } from "react";
import { getDesktopHost } from "@/desktop/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";

function notAllUsersMessage(install?: string): string {
  if (install === "development")
    return "Virtual screen setup needs an installed Amble. This is a development or unpackaged build, so it cannot set up virtual screens. Install Amble for all users, then refresh.";
  if (install === "per-user")
    return "This Amble is installed for your account only. Virtual screen setup needs the all-users installer (Program Files). Reinstall Amble for all users, then refresh.";
  return "Virtual screen setup needs the all-users Amble installer. Reinstall Amble for all users, then refresh.";
}

export function setupMessage(
  result: { status: string; reason?: string; code?: number | null; install?: string } | null,
): string | undefined {
  switch (result?.status) {
    case "cancelled":
      return "Setup was cancelled. Nothing changed. Choose Set up virtual screens to try again.";
    case "unsupported":
      return result.reason === "not-all-users-install"
        ? notAllUsersMessage(result.install)
        : "Virtual Screens are not available on this computer's operating system yet.";
    case "failed":
      return `Setup did not finish${typeof result.code === "number" ? ` (code ${result.code})` : ""}. Your displays are unchanged. Refresh status, or reinstall Amble for all users.`;
    default:
      return undefined;
  }
}

/**
 * One-time Windows setup on this computer. Offered only when the viewed host is the
 * desktop-managed local daemon; a remote client sees guidance text instead. Opening the
 * chooser never starts it, and a finished run only refreshes status; readiness still
 * comes from the host's own report.
 */
export function useVirtualDisplaySetup({
  serverId,
  onFinished,
}: {
  serverId: string;
  onFinished(): void;
}) {
  const isLocal = useIsLocalDaemon(serverId);
  const bridge = getDesktopHost()?.virtualDisplay;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = useCallback(async () => {
    if (!bridge || busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await bridge.setup();
      if (!mounted.current) return;
      setMessage(setupMessage(result));
      if (result.status === "done" || result.status === "failed") onFinished();
    } catch {
      if (mounted.current) setMessage(setupMessage({ status: "failed", code: null }));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [bridge, busy, onFinished]);
  return { available: isLocal && Boolean(bridge), busy, message, run };
}
