import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore, normalizeWorkspaceDescriptor } from "@/stores/session-store";
import { archiveWorkspaceAfterSuccess } from "@/workspace/workspace-archive";
import { isRetiredHostedProviderId } from "@/features/models/retired-hosted-models";
import { comparisonAccess, type ComparisonPorts, type ComparisonScope } from "./model";
import { comparisonStorage } from "./storage";

const comparisonInstructions =
  "Implement the task only in this comparison workspace. Keep this run independent of the other approach. Leave merging, integration, branch/worktree deletion and archival to the user's explicit Amble comparison or workspace controls. Report which tests actually ran and their results; do not claim unverified success.";

export function canReadComparisons(scope: ComparisonScope): boolean {
  const runtime = getHostRuntimeStore().getSnapshot(scope.serverId);
  const session = useSessionStore.getState().sessions[scope.serverId];
  const workspace = session?.workspaces.get(scope.workspaceId);
  return (
    comparisonAccess({
      connected: runtime?.connectionStatus === "online" && !runtime.authFailureReason,
      workspacePresent: Boolean(
        workspace &&
        workspace.projectId === scope.projectId &&
        workspace.workspaceDirectory === scope.cwd &&
        !workspace.archivingAt,
      ),
      projectPresent: session?.projects.has(scope.projectId) === true,
      permissions: session?.serverInfo?.permissions,
      features: session?.serverInfo?.features,
    }) && session?.clientGeneration === runtime?.clientGeneration
  );
}
export function createComparisonPorts(
  scope: ComparisonScope,
  client: DaemonClient,
  active: () => boolean,
  enabled: () => boolean,
): ComparisonPorts {
  const original = getHostRuntimeStore().getSnapshot(scope.serverId);
  const canRead = () => {
    const current = getHostRuntimeStore().getSnapshot(scope.serverId);
    return (
      active() &&
      canReadComparisons(scope) &&
      current?.client === client &&
      current.clientGeneration === original?.clientGeneration &&
      current.connectionEpoch === original?.connectionEpoch
    );
  };
  const assertRead = () => {
    if (!canRead()) throw new Error("COMPARE_ACCESS_UNAVAILABLE");
  };
  const assertWrite = () => {
    assertRead();
    if (!enabled()) throw new Error("COMPARE_READ_ONLY");
  };
  const assertRun = (run: import("./model").ComparisonRun) => {
    assertRead();
    const workspace = useSessionStore
      .getState()
      .sessions[scope.serverId]?.workspaces.get(run.workspaceId);
    if (
      !workspace ||
      workspace.projectId !== scope.projectId ||
      workspace.workspaceDirectory !== run.cwd ||
      workspace.archivingAt
    )
      throw new Error("COMPARE_SCOPE_CHANGED");
  };
  return {
    canRead,
    canWrite: () => canRead() && enabled(),
    providerAllowed: (provider) => !isRetiredHostedProviderId(provider),
    newId: randomUUID,
    now: () => new Date().toISOString(),
    storage: comparisonStorage(scope, AsyncStorage),
    snapshot: async (workspaceId) => {
      assertRead();
      const workspace = useSessionStore
        .getState()
        .sessions[scope.serverId]?.workspaces.get(workspaceId);
      if (!workspace || workspace.projectId !== scope.projectId || workspace.archivingAt)
        throw new Error("COMPARE_SCOPE_CHANGED");
      const snapshot = await client.workspaceGitToolsSnapshot(workspaceId);
      assertRead();
      if (snapshot.workspaceId !== workspaceId) throw new Error("COMPARE_SCOPE_CHANGED");
      return {
        head: snapshot.head,
        branch: snapshot.branch,
        dirty: snapshot.files.length > 0,
        inProgress: snapshot.inProgress !== null,
      };
    },
    prepare: async ({ comparison, run }) => {
      assertWrite();
      const payload = await client.createWorkspace({
        workspaceId: run.workspaceId,
        idempotencyKey: `compare:${comparison.id}:${run.workspaceId}`,
        title: run.branch,
        source: {
          kind: "worktree",
          cwd: scope.cwd,
          projectId: scope.projectId,
          action: "branch-off",
          refName: comparison.baseHead,
          branchName: run.branch,
          worktreeSlug: run.branch,
        },
      });
      assertRead();
      if (payload.error || !payload.workspace) throw new Error("COMPARE_WORKTREE_UNAVAILABLE");
      const workspace = normalizeWorkspaceDescriptor(payload.workspace);
      if (workspace.projectId !== scope.projectId) throw new Error("COMPARE_SCOPE_CHANGED");
      getHostRuntimeStore().acceptWorkspaceSnapshots(scope.serverId, [workspace]);
      return { workspaceId: workspace.id, cwd: workspace.workspaceDirectory };
    },
    launch: async ({ comparison, run }) => {
      assertWrite();
      assertRun(run);
      if (isRetiredHostedProviderId(run.profile.provider))
        throw new Error("COMPARE_TASK_OR_PROVIDER_UNAVAILABLE");
      const agent = await client.createAgent({
        agentId: run.agentId,
        workspaceId: run.workspaceId,
        idempotencyKey: `compare:${comparison.id}:${run.agentId}`,
        provider: run.profile.provider,
        model: run.profile.model,
        modeId: run.profile.modeId,
        thinkingOptionId: run.profile.thinkingOptionId,
        config: {
          provider: run.profile.provider,
          cwd: run.cwd!,
          model: run.profile.model,
          modeId: run.profile.modeId,
          thinkingOptionId: run.profile.thinkingOptionId,
          featureValues: run.profile.featureValues,
          systemPrompt: comparisonInstructions,
        },
        initialPrompt: comparison.task,
        taskMode: "agent",
        confirmRemoteAgent: true,
        autoArchive: false,
        labels: { comparisonId: comparison.id },
      });
      assertRead();
      if (
        agent.id !== run.agentId ||
        agent.workspaceId !== run.workspaceId ||
        agent.cwd !== run.cwd
      )
        throw new Error("COMPARE_SCOPE_CHANGED");
    },
    observe: async (run) => {
      assertRun(run);
      const result = await client.fetchAgent(run.agentId);
      assertRead();
      if (!result || result.agent.workspaceId !== run.workspaceId || result.agent.cwd !== run.cwd)
        throw new Error("COMPARE_RUN_UNAVAILABLE");
      const agent = result.agent;
      return {
        status: agent.status,
        busy:
          ["running", "initializing"].includes(agent.status) ||
          Boolean(agent.activeTurn) ||
          agent.pendingPermissions.length > 0,
      };
    },
    stop: async (run) => {
      assertWrite();
      assertRun(run);
      const result = await client.fetchAgent(run.agentId);
      assertWrite();
      assertRun(run);
      if (result?.agent.workspaceId !== run.workspaceId || result.agent.cwd !== run.cwd)
        throw new Error("COMPARE_SCOPE_CHANGED");
      await client.cancelAgent(run.agentId);
    },
    integrate: async (run, targetBranch) => {
      assertWrite();
      assertRun(run);
      const result = await client.checkoutMerge(run.cwd!, {
        baseRef: targetBranch,
        strategy: "merge",
        requireCleanTarget: true,
      });
      assertRead();
      if (result.error || !result.success) throw new Error("COMPARE_INTEGRATION_UNKNOWN");
    },
    archive: async (run) => {
      assertWrite();
      assertRun(run);
      await archiveWorkspaceAfterSuccess({
        client,
        workspace: { serverId: scope.serverId, workspaceId: run.workspaceId },
      });
    },
  };
}
