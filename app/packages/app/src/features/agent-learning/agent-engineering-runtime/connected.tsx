import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import type {
  ProviderCapability,
  ProviderRuntimeIdentity,
} from "@getpaseo/protocol/agent-engineering-runtime";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useStableEvent } from "@/hooks/use-stable-event";
import {
  getHostRuntimeStore,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";
import { RunEvidencePanel, evidenceStyles as styles } from "@/features/verification/run-evidence";
import { ProviderConformancePanel } from "@/features/providers/provider-conformance";
import { ProgressObserverPanel } from "@/features/verification/progress-observer";
import { openAgentEngineeringRuntimeModel, type EngineeringRuntimeClient } from "./model";

export interface AgentEngineeringRuntimeProps {
  serverId: string;
  projectId: string;
  workspaceId: string;
  agentId: string;
  cwd: string;
  active?: boolean;
  client?: EngineeringRuntimeClient | null;
  onOpenCheck?(receiptId: string): void;
  onOpenReview?(receiptId: string): void;
}
export function AgentEngineeringRuntime(props: AgentEngineeringRuntimeProps) {
  return (
    <ConnectedRuntime
      key={JSON.stringify([
        props.serverId,
        props.projectId,
        props.workspaceId,
        props.agentId,
        props.cwd,
      ])}
      {...props}
    />
  );
}
function useRuntimePlacement(props: AgentEngineeringRuntimeProps) {
  const session = useSessionStore((state) => state.sessions[props.serverId]);
  const computerId = session?.serverInfo?.serverId ?? null;
  const supported = session?.serverInfo?.features?.agentEngineering === true;
  const canRead = session?.serverInfo?.permissions?.includes("daemon.manage") === true;
  const agent = session?.agents.get(props.agentId) ?? session?.agentDetails.get(props.agentId);
  const presentationPath = normalizeWorkspacePath(props.cwd);
  const scope = useMemo(
    () =>
      computerId &&
      presentationPath &&
      agent?.workspaceId === props.workspaceId &&
      normalizeWorkspacePath(agent.cwd) === presentationPath
        ? {
            computerId,
            projectId: props.projectId,
            workspaceId: props.workspaceId,
            agentId: props.agentId,
            cwd: agent.cwd,
          }
        : null,
    [
      computerId,
      props.projectId,
      props.workspaceId,
      props.agentId,
      presentationPath,
      agent?.workspaceId,
      agent?.cwd,
    ],
  );
  return { computerId, supported, canRead, scope };
}
function ConnectedRuntime(props: AgentEngineeringRuntimeProps) {
  const runtimeClient = useHostRuntimeClient(props.serverId);
  const client = props.client === undefined ? runtimeClient : props.client;
  const connected = useHostRuntimeIsConnected(props.serverId);
  const retainedActive = useRetainedPanelActive();
  const active = props.active !== false && retainedActive;
  const { computerId, supported, canRead, scope } = useRuntimePlacement(props);
  const current = useStableEvent(() => {
    const live = useSessionStore.getState().sessions[props.serverId];
    const target = live?.agents.get(props.agentId) ?? live?.agentDetails.get(props.agentId);
    const host = getHostRuntimeStore().getSnapshot(props.serverId);
    return (
      active &&
      host?.connectionStatus === "online" &&
      host.client === client &&
      live?.serverInfo?.serverId === computerId &&
      live.serverInfo.features?.agentEngineering === true &&
      live.serverInfo.permissions?.includes("daemon.manage") === true &&
      target?.workspaceId === props.workspaceId &&
      target.cwd === scope?.cwd &&
      normalizeWorkspacePath(target.cwd) === normalizeWorkspacePath(props.cwd)
    );
  });
  const [model] = useState(openAgentEngineeringRuntimeModel);
  const refreshRun = useStableEvent(() => {
    void model.refreshRun();
  });
  const refreshProvider = useStableEvent(() => {
    void model.refreshProvider();
  });
  const refreshProgress = useStableEvent(() => {
    void model.refreshProgress();
  });
  const diagnose = useStableEvent(
    (capability: ProviderCapability, expected: ProviderRuntimeIdentity) => {
      void model.diagnose(capability, expected);
    },
  );
  useLayoutEffect(() => {
    model.setContext({ scope, client, active, connected, supported, canRead, current });
  }, [model, scope, client, active, connected, supported, canRead, current]);
  useLayoutEffect(() => () => model.close(), [model]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  if (!active) return null;
  if (!canRead)
    return (
      <Text style={styles.detail}>
        Run evidence requires this computer’s management permission.
      </Text>
    );
  if (!connected)
    return <Text style={styles.detail}>Connect to this computer to inspect run evidence.</Text>;
  if (!scope)
    return (
      <Text style={styles.detail}>
        Select a conversation in this workspace to inspect its run evidence.
      </Text>
    );
  if (!supported)
    return (
      <Text style={styles.detail}>
        Update this computer to inspect run evidence and provider capabilities.
      </Text>
    );
  return (
    <View style={styles.section} testID="agent-engineering-runtime">
      <RunEvidencePanel
        record={state.record}
        pending={state.busy}
        error={state.errors.run}
        onRefresh={refreshRun}
        onOpenCheck={props.onOpenCheck}
        onOpenReview={props.onOpenReview}
      />
      <ProviderConformancePanel
        report={state.report}
        pending={state.busy}
        error={state.errors.provider}
        onRefresh={refreshProvider}
        onDiagnose={diagnose}
      />
      <View style={styles.actions}>
        <Button size={size} variant="outline" disabled={state.busy} onPress={refreshProgress}>
          Refresh progress observations
        </Button>
      </View>
      {state.errors.progress ? (
        <Text style={styles.detail} accessibilityRole="alert">
          {state.errors.progress}
        </Text>
      ) : null}
      <ProgressObserverPanel snapshot={state.snapshot} />
    </View>
  );
}
