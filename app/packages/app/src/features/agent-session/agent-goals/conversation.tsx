import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSessionStore } from "@/stores/session-store";
import { getHostRuntimeStore, useHostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import { useAgentCommandsQuery } from "@/hooks/use-agent-commands-query";
import { canEditGoalObjective, openGoalActions } from "./actions";
import { readAgentGoal, supportsAgentGoal, type GoalAction } from "./observation";
import { AgentGoalSummary } from "./summary";

export function ConversationAgentGoal(props: { serverId: string; agentId: string }) {
  return <ConnectedGoal key={`${props.serverId}:${props.agentId}`} {...props} />;
}

function ConnectedGoal({ serverId, agentId }: Parameters<typeof ConversationAgentGoal>[0]) {
  const runtimeInfo = useSessionStore(
    (state) =>
      (
        state.sessions[serverId]?.agents.get(agentId) ??
        state.sessions[serverId]?.agentDetails.get(agentId)
      )?.runtimeInfo,
  );
  const archived = useSessionStore((state) =>
    Boolean(
      (
        state.sessions[serverId]?.agents.get(agentId) ??
        state.sessions[serverId]?.agentDetails.get(agentId)
      )?.archivedAt,
    ),
  );
  // App-only access never grants workspace.write. The host still enforces exact
  // device/project authorization on every incoming command and outgoing snapshot.
  const canView = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("workspace.write") === true,
  );
  const connection = useHostRuntimeConnectionStatus(serverId);
  const observation = useMemo(() => readAgentGoal(runtimeInfo, agentId), [runtimeInfo, agentId]);
  const commandQuery = useAgentCommandsQuery({
    serverId,
    agentId,
    enabled: canView && !("threadId" in observation),
  });
  const commandSupported = supportsAgentGoal(observation, commandQuery.commands);
  const commandRef = useRef(commandSupported);
  commandRef.current = commandSupported;
  const [model] = useState(() =>
    openGoalActions({
      read: () => {
        const session = useSessionStore.getState().sessions[serverId];
        const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
        const runtime = getHostRuntimeStore().getSnapshot(serverId);
        const current = readAgentGoal(agent?.runtimeInfo, agentId);
        return {
          agentId,
          observation: current,
          canAct: Boolean(
            agent &&
            !agent.archivedAt &&
            session?.serverInfo?.permissions?.includes("workspace.write") &&
            runtime?.connectionStatus === "online" &&
            runtime.client &&
            commandRef.current &&
            current.availability === "ready",
          ),
        };
      },
      send: async (target, text, options) => {
        const client = getHostRuntimeStore().getSnapshot(serverId)?.client;
        if (!client) throw new Error("AGENT_GOAL_OFFLINE");
        await client.sendAgentMessage(target, text, options);
      },
      edit: async (target, goalEdit) => {
        const client = getHostRuntimeStore().getSnapshot(serverId)?.client;
        if (!client) throw new Error("AGENT_GOAL_OFFLINE");
        await client.updateAgent(target, { goalEdit });
      },
    }),
  );
  const actionState = useSyncExternalStore(model.subscribe, model.getState);
  useEffect(() => {
    model.observe(observation);
  }, [model, observation]);
  useEffect(() => {
    model.activate();
    return () => model.close();
  }, [model]);
  const handleAction = useCallback(
    (action: GoalAction) => {
      void model.request(action);
    },
    [model],
  );
  const handleEdit = useCallback((objective: string) => model.edit(objective), [model]);
  if (!canView) return null;
  return (
    <AgentGoalSummary
      observation={observation}
      connection={connection}
      commandSupported={commandSupported}
      canAct={
        !archived &&
        connection === "online" &&
        observation.availability === "ready" &&
        commandSupported
      }
      actionState={actionState}
      onAction={handleAction}
      onEdit={canEditGoalObjective(observation) ? handleEdit : undefined}
    />
  );
}
