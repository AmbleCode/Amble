import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { AgentRemoteDesktopCalloutSource } from "./callout-source";
import {
  nextAgentDesktopPollDelay,
  type AgentDesktopControlAction,
  type AgentDesktopSessionRow,
} from "./model";

/**
 * Presents agent viewing sessions on every computer this device is connected to (ADR-0158), so any Owner device that
 * can reach a computer sees the note and can approve or stop. One watcher per host: it polls that host's Owner-only
 * list, shows the approval prompt and the "viewing" note, and sends the decision or Stop back to the same host. A host
 * that refuses (a Viewer or app-only device) or does not know the message (an older host) just backs off; nothing is
 * approved by a failed call. Mounted once in the app shell.
 */
export function AgentRemoteDesktopHost() {
  const hosts = useHosts();
  const localId = useLocalDaemonServerId();
  return (
    <>
      {hosts.map((host) => (
        <HostWatcher
          key={host.serverId}
          serverId={host.serverId}
          computerName={host.serverId === localId ? "this computer" : host.label}
        />
      ))}
    </>
  );
}

function HostWatcher({ serverId, computerName }: { serverId: string; computerName: string }) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  // COMPAT(agentDesktopControl): older hosts know nothing about control.
  const controlSupported = useHostFeature(serverId, "agentDesktopControl");
  const [sessions, setSessions] = useState<readonly AgentDesktopSessionRow[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const refreshRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!serverId || !client || !connected) {
      setSessions([]);
      refreshRef.current = () => undefined;
      return;
    }
    let disposed = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      clearTimeout(timer);
      try {
        // Saying this device shows the control note is what lets the host offer control at all.
        const reply = controlSupported
          ? await client.agentDesktopSessions("list", undefined, true)
          : await client.agentDesktopSessions("list");
        if (disposed) return;
        failures = 0;
        setNowMs(Date.now());
        setSessions(reply.sessions);
      } catch {
        failures += 1;
      }
      if (!disposed) timer = setTimeout(() => void poll(), nextAgentDesktopPollDelay(failures));
    };
    refreshRef.current = () => void poll();
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
      refreshRef.current = () => undefined;
      setSessions([]);
    };
  }, [client, connected, controlSupported, serverId]);

  const act = useCallback(
    (
      action: "approve" | "deny" | "approve-control" | "deny-control" | AgentDesktopControlAction,
      sessionId: string,
    ) => {
      if (!client) return;
      void client
        .agentDesktopSessions(action, sessionId)
        .catch(() => undefined)
        .finally(() => refreshRef.current());
    },
    [client],
  );
  const onDecide = useCallback(
    (id: string, decision: "approve" | "deny") => act(decision, id),
    [act],
  );
  const onStop = useCallback((id: string) => act("stop", id), [act]);
  const onDecideControl = useCallback(
    (id: string, decision: "approve-control" | "deny-control") => act(decision, id),
    [act],
  );
  const onControl = useCallback(
    (id: string, action: AgentDesktopControlAction) => act(action, id),
    [act],
  );

  return (
    <AgentRemoteDesktopCalloutSource
      sessions={sessions}
      computerName={computerName}
      hostKey={serverId}
      nowMs={nowMs}
      onDecide={onDecide}
      onStop={onStop}
      onDecideControl={onDecideControl}
      onControl={onControl}
    />
  );
}
