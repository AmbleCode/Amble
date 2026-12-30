import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { useShallow } from "zustand/shallow";
import { attachAgentNote } from "@/features/app-development/app-preview";
import {
  useAgentWorkspaceActions,
  WorkspaceConversationProvider,
} from "@/features/agent-session/agent-app-actions/workspace/index";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import type { StreamItem } from "@/types/stream";
import { ProjectContextSheet } from "./sheet";

type ConversationTarget = { kind: "agent"; agentId: string } | { kind: "draft"; draftId: string };
export interface WorkspaceContextToolsInput {
  serverId: string;
  workspaceId: string;
  projectId?: string;
  projectName: string;
  fallbackProjectName?: string;
  cwd: string | null;
  client: DaemonClient | null;
  connected?: boolean;
  active: boolean;
  compact: boolean;
  conversationTarget?: { kind: string; agentId?: string; draftId?: string } | null;
  activeTab?: {
    descriptor: { target: { kind: string; agentId?: string; draftId?: string } };
  } | null;
  onOpenFile?: (path: string) => void;
}
function normalizeConversationTarget(
  target: WorkspaceContextToolsInput["conversationTarget"],
): ConversationTarget | null {
  if (target?.kind === "agent" && target.agentId) return { kind: "agent", agentId: target.agentId };
  if (target?.kind === "draft" && target.draftId) return { kind: "draft", draftId: target.draftId };
  return null;
}

// The workspace screen calls this hook, so it reads only what the tools show: the whole session
// changes with every agent on the computer.
function useContextSession(serverId: string, target: ConversationTarget | null) {
  const agentId = target?.kind === "agent" ? target.agentId : "";
  return useSessionStore(
    useShallow((state) => {
      const session = state.sessions[serverId];
      return {
        serverInfo: session?.serverInfo,
        agent: session?.agents.get(agentId),
        streamHead: session?.agentStreamHead.get(agentId),
        streamTail: session?.agentStreamTail.get(agentId),
      };
    }),
  );
}

export function useWorkspaceContextTools(input: WorkspaceContextToolsInput) {
  const { serverId, workspaceId, compact, conversationTarget, activeTab, onOpenFile } = input;
  const { projectId, projectName, cwd, client, active } = resolveContextScope(input);
  const target = useMemo(
    () => normalizeConversationTarget(activeTab?.descriptor.target ?? conversationTarget),
    [activeTab, conversationTarget],
  );
  const [contextVisible, setContextVisible] = useState(false);
  const session = useContextSession(serverId, target);
  const { agent, streamHead, streamTail } = session;
  const generation = useRef(0);
  const applyPending = useRef(false);
  const invalidate = useCallback(() => {
    generation.current++;
    applyPending.current = false;
  }, []);
  const scopeKey = JSON.stringify([serverId, projectId, workspaceId, cwd]);
  const targetKey = JSON.stringify(target);
  const currentContext = useRef({ scopeKey, targetKey, active, client, visible: contextVisible });
  currentContext.current = { scopeKey, targetKey, active, client, visible: contextVisible };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    invalidate();
    setContextVisible(false);
    return invalidate;
  }, [scopeKey, invalidate]);
  useEffect(() => {
    invalidate();
    return invalidate;
  }, [targetKey, invalidate]);
  useEffect(() => {
    invalidate();
    return invalidate;
  }, [client, active, invalidate]);
  useEffect(() => {
    invalidate();
    return invalidate;
  }, [contextVisible, invalidate]);
  const computerName = session.serverInfo?.hostname || serverId;
  const agentMatches = agentBelongsToWorkspace(agent, workspaceId, cwd);
  const conversationItems = useMemo<StreamItem[]>(
    () => (agentMatches ? [...(streamHead ?? []), ...(streamTail ?? [])] : []),
    [agentMatches, streamHead, streamTail],
  );
  const onUse = useCallback(
    async (selection: DesignContextSelection, expectedTarget?: ConversationTarget | null) => {
      if (!active || applyPending.current) throw new Error("PROJECT_CONTEXT_INACTIVE");
      applyPending.current = true;
      const current = generation.current;
      const isActive = () => current === generation.current && active;
      try {
        const result = await attachAgentNote({
          serverId,
          workspaceId,
          compact,
          text: selection.text,
          files: selection.files,
          isActive,
          isTargetAllowed: (candidate) =>
            (!expectedTarget ||
              (candidate.kind === "agent" && expectedTarget.kind === "agent"
                ? candidate.agentId === expectedTarget.agentId
                : candidate.kind === "draft" &&
                  expectedTarget.kind === "draft" &&
                  candidate.draftId === expectedTarget.draftId)) &&
            (candidate.kind === "draft" ||
              agentBelongsToWorkspace(
                useSessionStore.getState().sessions[serverId]?.agents.get(candidate.agentId),
                workspaceId,
                cwd,
              )),
        });
        if (!result || !isActive()) throw new Error("PROJECT_CONTEXT_INACTIVE");
      } finally {
        if (isActive()) applyPending.current = false;
      }
    },
    [active, serverId, workspaceId, compact, cwd],
  );
  const openProjectContext = useCallback(() => setContextVisible(true), []);
  const onUseContext = useCallback(
    async (selection: DesignContextSelection) => {
      const current = currentContext.current;
      if (
        !mounted.current ||
        !current.active ||
        !current.visible ||
        current.client !== client ||
        current.scopeKey !== scopeKey ||
        current.targetKey !== targetKey
      )
        throw new Error("PROJECT_CONTEXT_INACTIVE");
      await onUse(selection, target);
    },
    [client, scopeKey, targetKey, target, onUse],
  );
  const closeContext = useCallback(() => {
    currentContext.current.visible = false;
    setContextVisible(false);
  }, []);
  const conversation = useMemo(
    () =>
      active && target?.kind === "agent" && agentMatches
        ? { serverId, workspaceId, agentId: target.agentId }
        : null,
    [active, target, agentMatches, serverId, workspaceId],
  );
  useAgentWorkspaceActions({
    serverId,
    workspaceId,
    agentId: conversation?.agentId,
    active: active && Boolean(conversation),
  });
  const sheets = (
    <ProjectContextSheet
      serverId={serverId}
      workspaceId={workspaceId}
      projectId={projectId}
      projectName={projectName}
      computerName={computerName}
      cwd={cwd}
      scopeKey={scopeKey}
      client={client}
      visible={active && contextVisible}
      onClose={closeContext}
      onUse={onUseContext}
      agent={agentMatches ? agent : null}
      conversationItems={conversationItems}
      onOpenFile={onOpenFile}
    />
  );
  // Message menus inside the workspace register their targets against this conversation.
  const withConversation = (children: ReactNode) => (
    <WorkspaceConversationProvider target={conversation} active={active}>
      {children}
    </WorkspaceConversationProvider>
  );
  return { openProjectContext, sheets, withConversation };
}
function resolveContextScope(input: WorkspaceContextToolsInput) {
  const cwd = input.cwd ?? "";
  return {
    projectId: input.projectId ?? input.workspaceId,
    projectName: input.projectName || input.fallbackProjectName || input.workspaceId,
    cwd,
    client: input.connected === false ? null : input.client,
    active: input.active && Boolean(cwd),
  };
}
function agentBelongsToWorkspace(
  agent: Agent | null | undefined,
  workspaceId: string,
  cwd: string,
) {
  if (!agent) return false;
  if (agent.workspaceId) return agent.workspaceId === workspaceId;
  return agent.cwd === cwd;
}
