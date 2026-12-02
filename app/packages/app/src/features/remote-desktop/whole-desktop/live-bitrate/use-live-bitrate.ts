import { useCallback, useEffect, useRef, useState } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

interface DesktopBitrateControlOptions {
  scope: object;
  client: Pick<DaemonClient, "updateDesktopBitrate"> | null;
  sessionId: string | null;
  supported: boolean;
  allowed: boolean;
  ready: boolean;
  onReconnect(value: number | null): void;
  onApplied(value: number | null): void;
}

/** User actions only; capture, authorization and update serialization keep their existing owners. */
export function useDesktopBitrateControl(options: DesktopBitrateControlOptions) {
  const latest = useRef(options);
  latest.current = options;
  const mounted = useRef(true);
  const pending = useRef<{ scope: object; operation: object } | null>(null);
  const [state, setState] = useState<{ scope: object; pending: boolean; feedback: string } | null>(
    null,
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const scope = options.scope;
  const select = useCallback(
    async (value: number | null) => {
      const target = latest.current;
      if (target.scope !== scope || !target.allowed || pending.current?.scope === scope) return;
      if (!target.supported) {
        target.onReconnect(value);
        return;
      }
      if (!target.ready || !target.client || !target.sessionId) return;
      const operation = {};
      pending.current = { scope, operation };
      setState({ scope, pending: true, feedback: "Updating bitrate…" });
      const sameTarget = () =>
        mounted.current &&
        latest.current.scope === scope &&
        latest.current.client === target.client &&
        latest.current.sessionId === target.sessionId;
      let feedback =
        "Bitrate change could not be confirmed. Check the stream, then select a bitrate or reconnect.";
      try {
        const response = await target.client.updateDesktopBitrate({
          sessionId: target.sessionId,
          maxBitrateKbps: value,
        });
        if (sameTarget() && latest.current.allowed && response.result.status === "applied") {
          latest.current.onApplied(response.result.maxBitrateKbps);
          feedback = `Bitrate updated · ceiling ${response.result.effectiveMaxBitrateKbps / 1000} Mbps`;
        }
      } catch {
        // The host may have applied an update whose acknowledgment was lost. Never resend automatically.
      } finally {
        if (pending.current?.operation === operation) pending.current = null;
        if (sameTarget()) setState({ scope, pending: false, feedback });
      }
    },
    [scope],
  );
  return {
    select,
    pending: state?.scope === scope && state.pending,
    feedback: state?.scope === scope ? state.feedback : "",
  };
}
