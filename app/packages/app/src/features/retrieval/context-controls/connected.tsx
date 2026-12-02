import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/contexts/toast-context";
import { useStableEvent } from "@/hooks/use-stable-event";
import { getHostRuntimeStore, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { contextControlAvailability } from "./model";
import { ContextControlsPanel } from "./panel";

interface Props {
  serverId: string;
  agentId: string;
  commands: readonly { name: string; kind?: string }[];
  onCompact: () => Promise<void>;
}

export function ContextControls(props: Props) {
  return <ConnectedControls key={`${props.serverId}:${props.agentId}`} {...props} />;
}

function ConnectedControls({ serverId, agentId, commands, onCompact }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const connected = useHostRuntimeIsConnected(serverId);
  const session = useSessionStore((state) => state.sessions[serverId]);
  const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const panelActive = useRetainedPanelActive();
  const active = useRef(panelActive);
  active.current = panelActive;
  useEffect(() => {
    active.current = panelActive;
    return () => {
      active.current = false;
    };
  }, [panelActive]);
  const readAvailability = useStableEvent(() => {
    const current = useSessionStore.getState().sessions[serverId];
    const target = current?.agents.get(agentId) ?? current?.agentDetails.get(agentId);
    return contextControlAvailability({
      connected: getHostRuntimeStore().getSnapshot(serverId)?.connectionStatus === "online",
      writable:
        active.current && current?.serverInfo?.permissions?.includes("workspace.write") === true,
      status: target?.status,
      archived: Boolean(target?.archivedAt),
      pendingPermission:
        Boolean(target?.pendingPermissions.length) ||
        [...(current?.pendingPermissions.values() ?? [])].some((item) => item.agentId === agentId),
      commands,
    });
  });
  // Subscribe to connection/session above; opening only reads these existing observations.
  const availability = contextControlAvailability({
    connected,
    writable: panelActive && session?.serverInfo?.permissions?.includes("workspace.write") === true,
    status: agent?.status,
    archived: Boolean(agent?.archivedAt),
    pendingPermission:
      Boolean(agent?.pendingPermissions.length) ||
      [...(session?.pendingPermissions.values() ?? [])].some((item) => item.agentId === agentId),
    commands,
  });
  const compact = useStableEvent(async () => {
    if (pending.current || readAvailability().compact !== null) return;
    const current = useSessionStore.getState().sessions[serverId];
    const target = current?.agents.get(agentId) ?? current?.agentDetails.get(agentId);
    if (!target) return;
    const sameScope = () => {
      const latest = useSessionStore.getState().sessions[serverId];
      const now = latest?.agents.get(agentId) ?? latest?.agentDetails.get(agentId);
      return (
        active.current &&
        now?.cwd === target.cwd &&
        now?.workspaceId === target.workspaceId &&
        now?.provider === target.provider
      );
    };
    pending.current = true;
    setBusy(true);
    try {
      await onCompact();
    } catch {
      if (sameScope()) toast.error(t("contextControls.failed"));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  });
  if (!agent) return null;
  return <ContextControlsPanel availability={availability} pending={busy} onCompact={compact} />;
}
