import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { useShallow } from "zustand/shallow";
import { useDraftStore } from "@/stores/draft-store";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import {
  useWorkspaceAttachmentsStore,
  buildWorkspaceAttachmentScopeKey,
} from "@/attachments/workspace-attachments-store";
import { attachAgentNote } from "@/features/app-development/app-preview";
import { ReviewPacketSheet } from "@/features/review/review-packet";
import { WorkspaceReviewProvider } from "@/features/review/review-packet/entry";
import { useAgentWorkspaceActions } from "@/features/agent-session/agent-app-actions/workspace/index";
import { collectLibraryArtifacts } from "@/features/agent-session/artifacts-library";
import {
  createVerificationAuthority,
  verificationAuthorityKey,
  type VerificationAuthorityState,
} from "@/features/verification/verification-runs/authority/index";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import type { StreamItem } from "@/types/stream";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { ProjectContextSheet } from "./sheet";
import { collectReviewScreenshots } from "./media";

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
  onReviewChanges?: () => void;
  onTryApp?: () => void;
  onOpenReviewFile?: (request: WorkspaceFileOpenRequest) => void;
  onOpenReviewCommit?: (sha: string) => void;
}
function targetDraftKey(serverId: string, target: ConversationTarget | null | undefined) {
  if (!target) return "";
  return buildDraftStoreKey({
    serverId,
    agentId: target.kind === "agent" ? target.agentId : "",
    draftId: target.kind === "draft" ? target.draftId : undefined,
  });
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
function useContextSession(
  serverId: string,
  workspaceId: string,
  target: ConversationTarget | null,
) {
  const agentId = target?.kind === "agent" ? target.agentId : "";
  return useSessionStore(
    useShallow((state) => {
      const session = state.sessions[serverId];
      return {
        serverInfo: session?.serverInfo,
        clientGeneration: session?.clientGeneration,
        workspace: session?.workspaces?.get(workspaceId),
        agent: session?.agents.get(agentId),
        streamHead: session?.agentStreamHead.get(agentId),
        streamTail: session?.agentStreamTail.get(agentId),
      };
    }),
  );
}

function useScopedVerificationAuthority(
  read: () => VerificationAuthorityState,
  revision: string,
  permissions: VerificationAuthorityState["permissions"],
) {
  // All three identity keys recreate the guard, including same-reader permission
  // replacement and connection revisions. The guard itself still reads live state.
  const identity = useMemo(() => ({ read, revision, permissions }), [read, revision, permissions]);
  return useMemo(() => createVerificationAuthority(identity.read), [identity]);
}

export function useWorkspaceContextTools(input: WorkspaceContextToolsInput) {
  const { serverId, workspaceId, compact, conversationTarget, activeTab, onOpenFile } = input;
  const { projectId, projectName, cwd, client, active } = resolveContextScope(input);
  const target = useMemo(
    () => normalizeConversationTarget(activeTab?.descriptor.target ?? conversationTarget),
    [activeTab, conversationTarget],
  );
  const [contextVisible, setContextVisible] = useState(false);
  const [reviewVisible, setReviewVisible] = useState(false);
  const session = useContextSession(serverId, workspaceId, target);
  const { agent, streamHead, streamTail } = session;
  const hostRuntime = getHostRuntimeStore();
  // Subscribe to reconnect/auth changes; the guard also reads their live state before callbacks.
  useHostRuntimeSnapshot(serverId);
  const draftKey = targetDraftKey(serverId, target);
  const draftRecord = useDraftStore((state) => state.drafts[draftKey]);
  const annotationsKey = buildWorkspaceAttachmentScopeKey({ serverId, workspaceId, cwd });
  const annotations = useWorkspaceAttachmentsStore(
    (state) => state.attachmentsByScope[annotationsKey],
  );
  const generation = useRef(0);
  const applyPending = useRef(false);
  const invalidate = useCallback(() => {
    generation.current++;
    applyPending.current = false;
  }, []);
  const scopeKey = JSON.stringify([serverId, projectId, workspaceId, cwd]);
  const targetKey = JSON.stringify(target);
  // Current scope is read synchronously by retained sheet callbacks, before effects run.
  const currentReview = useRef({ scopeKey, targetKey, active, client, visible: reviewVisible });
  currentReview.current = { scopeKey, targetKey, active, client, visible: reviewVisible };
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
    setReviewVisible(false);
    return invalidate;
  }, [scopeKey, invalidate]);
  useEffect(() => {
    invalidate();
    setReviewVisible(false);
    return invalidate;
  }, [targetKey, invalidate]);
  useEffect(() => {
    invalidate();
    return invalidate;
  }, [client, active, invalidate]);
  useEffect(() => {
    invalidate();
    return invalidate;
  }, [contextVisible, reviewVisible, invalidate]);
  const computerName = session.serverInfo?.hostname || serverId;
  const agentMatches = agentBelongsToWorkspace(agent, workspaceId, cwd);
  const conversationItems = useMemo<StreamItem[]>(
    () => (agentMatches ? [...(streamHead ?? []), ...(streamTail ?? [])] : []),
    [agentMatches, streamHead, streamTail],
  );
  const screenshots = useMemo(() => {
    const draft = draftRecord ? useDraftStore.getState().getDraftInput(draftKey) : null;
    let draftAttachments = draft?.attachments ?? [];
    if (target?.kind === "agent" && !agentMatches) draftAttachments = [];
    return collectReviewScreenshots({
      draftAttachments,
      streamItems: conversationItems,
      annotations: annotations ?? [],
      cwd,
    });
  }, [draftRecord, draftKey, target, agentMatches, conversationItems, annotations, cwd]);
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
  const onRepair = useCallback(
    async (text: string) => {
      const current = currentReview.current;
      if (
        !mounted.current ||
        !current.active ||
        !current.visible ||
        !current.client ||
        current.scopeKey !== scopeKey ||
        current.targetKey !== targetKey
      )
        throw new Error("REVIEW_REPAIR_DRAFT_INACTIVE");
      await onUse({ text, files: [] }, target);
    },
    [scopeKey, targetKey, target, onUse],
  );
  const openReviewPacket = useCallback(() => setReviewVisible(true), []);
  const closeContext = useCallback(() => {
    currentContext.current.visible = false;
    setContextVisible(false);
  }, []);
  const closeReview = useCallback(() => {
    currentReview.current.visible = false;
    setReviewVisible(false);
  }, []);
  const navigateFromReview = useCallback(
    (navigate: () => void) => {
      const current = currentReview.current;
      if (
        !mounted.current ||
        !current.visible ||
        !current.active ||
        !current.client ||
        current.scopeKey !== scopeKey ||
        current.targetKey !== targetKey
      )
        return;
      closeReview();
      navigate();
    },
    [scopeKey, targetKey, closeReview],
  );
  const reviewChanges = input.onReviewChanges;
  const tryApp = input.onTryApp;
  const openReviewFile = input.onOpenReviewFile;
  const openReviewCommit = input.onOpenReviewCommit;
  const handleReviewChanges = useCallback(() => {
    if (reviewChanges) navigateFromReview(reviewChanges);
  }, [reviewChanges, navigateFromReview]);
  const handleTryApp = useCallback(() => {
    if (tryApp) navigateFromReview(tryApp);
  }, [tryApp, navigateFromReview]);
  const handleOpenReviewFile = useCallback(
    (request: WorkspaceFileOpenRequest) => {
      if (openReviewFile) navigateFromReview(() => openReviewFile(request));
    },
    [openReviewFile, navigateFromReview],
  );
  const handleOpenReviewCommit = useCallback(
    (sha: string) => {
      if (openReviewCommit && /^[a-f0-9]{40,64}$/i.test(sha))
        navigateFromReview(() => openReviewCommit(sha));
    },
    [openReviewCommit, navigateFromReview],
  );
  const reviewConversation = useMemo(
    () =>
      active && target?.kind === "agent" && agentMatches
        ? { serverId, workspaceId, agentId: target.agentId }
        : null,
    [active, target, agentMatches, serverId, workspaceId],
  );
  const scope = useMemo(
    () => ({ serverId, project: projectName, computer: computerName, cwd, workspaceId }),
    [serverId, projectName, computerName, cwd, workspaceId],
  );
  const currentWorkspace = session.workspace;
  const readVerificationAuthority = useCallback((): VerificationAuthorityState => {
    const liveSession = useSessionStore.getState().sessions[serverId];
    const liveRuntime = hostRuntime.getSnapshot(serverId);
    const liveWorkspace = liveSession?.workspaces?.get(workspaceId);
    return {
      permissions: liveSession?.serverInfo?.permissions,
      clientGeneration: liveSession?.clientGeneration ?? null,
      runtimeGeneration: liveRuntime?.clientGeneration ?? null,
      connectionEpoch: liveRuntime?.connectionEpoch ?? null,
      connected: input.connected !== false && isHostRuntimeConnected(liveRuntime),
      authFailed: Boolean(liveRuntime?.authFailureReason),
      clientMatches: Boolean(client && liveRuntime?.client === client),
      workspacePresent: Boolean(liveWorkspace),
      projectId: liveWorkspace?.projectId ?? input.projectId ?? null,
      cwd: liveWorkspace?.workspaceDirectory ?? cwd,
    };
  }, [hostRuntime, serverId, workspaceId, input.connected, input.projectId, client, cwd]);
  const authorityRevision = verificationAuthorityKey(readVerificationAuthority());
  const verificationAuthority = useScopedVerificationAuthority(
    readVerificationAuthority,
    authorityRevision,
    session.serverInfo?.permissions,
  );
  useAgentWorkspaceActions({
    serverId,
    workspaceId,
    agentId: reviewConversation?.agentId,
    workspaceRoot: cwd,
    authorityKey: authorityRevision,
    active: active && Boolean(reviewConversation),
    current: () =>
      currentReview.current.active &&
      currentReview.current.scopeKey === scopeKey &&
      currentReview.current.targetKey === targetKey &&
      Boolean(reviewConversation) &&
      readVerificationAuthority().workspacePresent &&
      readVerificationAuthority().permissions?.includes("workspace.write") === true &&
      verificationAuthority.isCurrent(),
    openReview: openReviewPacket,
  });
  const verificationContext = useMemo(() => {
    const actualProjectId = currentWorkspace?.projectId ?? input.projectId;
    return {
      projectId: actualProjectId,
      authorityRevision: verificationAuthority.revision,
      access: verificationAuthority.access,
      isCurrentAuthority: verificationAuthority.isCurrent,
      conversationId: target?.kind === "agent" && agentMatches ? target.agentId : undefined,
      artifacts:
        actualProjectId && target?.kind === "agent" && agentMatches
          ? collectLibraryArtifacts(
              {
                serverId,
                serverName: computerName,
                agentId: target.agentId,
                agentTitle: agent?.title ?? "",
                projectId: actualProjectId,
                projectName,
                workspaceId,
                workspaceName: currentWorkspace?.name ?? projectName,
                cwd,
                archived: Boolean(agent?.archivedAt),
              },
              conversationItems.filter((item) => Boolean(item.timelineCursor)),
            ).filter((ref) => Boolean(ref.cursor))
          : [],
    };
  }, [
    currentWorkspace,
    input.projectId,
    target,
    agentMatches,
    conversationItems,
    serverId,
    computerName,
    agent,
    projectName,
    workspaceId,
    cwd,
    verificationAuthority,
  ]);
  const sheets = (
    <>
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
      <ReviewPacketSheet
        client={client}
        scope={scope}
        visible={active && reviewVisible}
        onClose={closeReview}
        screenshots={screenshots}
        onRepair={onRepair}
        onReviewChanges={reviewChanges ? handleReviewChanges : undefined}
        onTryApp={tryApp ? handleTryApp : undefined}
        onOpenReviewFile={openReviewFile ? handleOpenReviewFile : undefined}
        onOpenReviewCommit={openReviewCommit ? handleOpenReviewCommit : undefined}
        conversation={reviewConversation}
        verificationContext={verificationContext}
      />
    </>
  );
  // Message menus inside the workspace register their review targets against this conversation.
  const withReviewEntry = (children: ReactNode) => (
    <WorkspaceReviewProvider target={reviewConversation} active={active} onOpen={openReviewPacket}>
      {children}
    </WorkspaceReviewProvider>
  );
  return { openProjectContext, openReviewPacket, reviewConversation, sheets, withReviewEntry };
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
