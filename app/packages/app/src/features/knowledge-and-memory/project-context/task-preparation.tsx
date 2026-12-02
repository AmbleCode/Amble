import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { TaskContext, type TaskContextRequest } from "@/features/agent-session/task-context";
import { WorkerRetrieval } from "@/features/retrieval/worker-retrieval";
import type { ProjectMemoryClient } from "@/features/knowledge-and-memory/project-memory/persistence/index";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";

export type EngineeringClient = Pick<DaemonClient, "agentEngineering">;

/** Composes existing draft and selected-computer owners; opening starts no work. */
export function TaskPreparation(props: {
  serverId: string;
  projectId: string;
  workspaceId?: string;
  agent: Agent | null | undefined;
  client: (ProjectMemoryClient & Partial<EngineeringClient>) | null;
  cwd: string;
  active: boolean;
  onUse(selection: DesignContextSelection): Promise<void>;
}) {
  const supported = useSessionStore(
    (state) => state.sessions[props.serverId]?.serverInfo?.features?.agentEngineering === true,
  );
  const allowed = useSessionStore(
    (state) =>
      state.sessions[props.serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const workspaceId = props.workspaceId ?? props.agent?.workspaceId;
  const agentId = props.agent?.id;
  const agentWorkspaceId = props.agent?.workspaceId;
  const agentCwd = props.agent?.cwd;
  const uiCwd = normalizeWorkspacePath(props.cwd);
  const scope = useMemo(
    () =>
      agentId !== undefined &&
      workspaceId &&
      agentWorkspaceId === workspaceId &&
      uiCwd !== null &&
      normalizeWorkspacePath(agentCwd) === uiCwd
        ? { projectId: props.projectId, workspaceId, agentId }
        : null,
    [props.projectId, workspaceId, agentId, agentWorkspaceId, agentCwd, uiCwd],
  );
  const client = props.client;
  const ports = useMemo(() => {
    if (!scope || !agentCwd || !client?.agentEngineering || !supported || !allowed) return null;
    const request = async (input: Parameters<EngineeringClient["agentEngineering"]>[0]["input"]) =>
      client.agentEngineering!({ ...scope, cwd: agentCwd, input });
    return {
      async prepareTaskContext(_scope: typeof scope, input: TaskContextRequest) {
        const result = await request({ action: "context.prepare", request: input });
        if (result.action !== "context.prepare") throw new Error("TASK_CONTEXT_SCOPE_CHANGED");
        return result.plan;
      },
      async useTaskContext(_scope: typeof scope, planId: string) {
        const result = await request({ action: "context.use", planId });
        if (result.action !== "context.use") throw new Error("TASK_CONTEXT_SCOPE_CHANGED");
        return result;
      },
      async startWorkerRetrieval(
        _scope: typeof scope,
        packet: import("@getpaseo/protocol/agent-engineering").WorkerRetrievalReport["packet"],
      ) {
        const result = await request({ action: "retrieval.start", packet });
        if (result.action !== "retrieval.start") throw new Error("WORKER_RETRIEVAL_SCOPE_CHANGED");
        return result.report;
      },
      async runWorkerRetrievalRound(
        _scope: typeof scope,
        id: string,
        query: string,
        channels: ("lexical" | "knowledge" | "semantic")[],
      ) {
        const result = await request({ action: "retrieval.round", id, query, channels });
        if (result.action !== "retrieval.round") throw new Error("WORKER_RETRIEVAL_SCOPE_CHANGED");
        return result.report;
      },
      async finishWorkerRetrieval(_scope: typeof scope, id: string, unresolved: string[]) {
        const result = await request({ action: "retrieval.finish", id, unresolved });
        if (result.action !== "retrieval.finish") throw new Error("WORKER_RETRIEVAL_SCOPE_CHANGED");
        return result.report;
      },
    };
  }, [scope, client, agentCwd, supported, allowed]);
  if (!scope)
    return (
      <Text style={styles.feedback}>
        Select a conversation in this workspace to prepare its task context.
      </Text>
    );
  if (!allowed)
    return (
      <Text style={styles.feedback}>
        Task context requires this computer’s management permission.
      </Text>
    );
  if (!supported)
    return (
      <Text style={styles.feedback}>
        Task context is unavailable on this computer. Update Amble to use it.
      </Text>
    );
  return (
    <View style={styles.content}>
      <TaskContext
        scope={scope}
        client={ports}
        memoryClient={client}
        cwd={props.cwd}
        active={props.active}
        onUse={props.onUse}
      />
      <WorkerRetrieval scope={scope} client={ports} active={props.active} onUse={props.onUse} />
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[6], minWidth: 0 },
  feedback: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
