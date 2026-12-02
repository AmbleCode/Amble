import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { randomUUID } from "expo-crypto";
import { getHostRuntimeStore, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useRetainedPanelActive } from "@/components/retained-panel";
import {
  selectAgentTurnPresentation,
  useSessionStore,
  type WorkspaceDescriptor,
} from "@/stores/session-store";
import {
  useTestEvidenceStore,
  testEvidenceKey,
  type TestEvidenceRecord,
} from "@/features/verification/project-tests";
import { useReviewTestEvidence } from "@/features/review/review-packet/evidence/index";
import type { PrPaneData } from "@/git/pull-request-panel";
import {
  actionableFeedback,
  eligibleRepairAgent,
  linkVerification,
  repairBlocker,
  repairContextKey,
  repairScopeKey,
  selectFeedback,
  type RepairAgent,
  type RepairContext,
  type RepairScope,
} from "./model";
import {
  assignFeedback,
  sendDraftTask,
  type FeedbackTaskClient,
  type FeedbackTaskPort,
} from "./workflow";
import { EMPTY_REPAIR_DRAFT, reserveFeedback, settleFeedback, useRepairStore } from "./store";
import { loadTriageIssues } from "./issues";

/**
 * The slice of the Git workbench state the repair hook reads. Amble's native Git workbench
 * (`@/git/native-tools`) is not available here, so this is declared structurally.
 */
export interface RepairGitState {
  load: string;
  pending: boolean;
  snapshot: { branch: string | null; head: string | null; stateToken: string | null } | null;
}

export interface GitHubFeedbackProps {
  scope: RepairScope;
  data: PrPaneData;
  git: RepairGitState;
  loading: boolean;
  failed: boolean;
  tools?: boolean;
}

function readAgents(scope: RepairScope): RepairAgent[] {
  const session = useSessionStore.getState().sessions[scope.serverId];
  return [...(session?.agents.values() ?? [])]
    .map((agent) => ({
      id: agent.id,
      title: agent.title,
      cwd: agent.cwd,
      workspaceId: agent.workspaceId,
      archivedAt: agent.archivedAt,
      provider: agent.provider,
      model: agent.model,
      busy: selectAgentTurnPresentation(session, agent.id).isActive,
    }))
    .filter((agent) => eligibleRepairAgent(agent, scope));
}

function workspaceAuthorized(
  scope: RepairScope,
  permissions: readonly string[] | undefined,
  workspace: WorkspaceDescriptor | undefined,
): boolean {
  // Missing handshake authority is unavailable for this additive feature.
  return (
    permissions?.includes("workspace.read") === true &&
    permissions.includes("workspace.write") &&
    workspace?.workspaceDirectory === scope.cwd &&
    !workspace.archivingAt
  );
}

function readHostContext(scope: RepairScope) {
  const live = getHostRuntimeStore().getSnapshot(scope.serverId);
  const host = useSessionStore.getState().sessions[scope.serverId];
  const workspace = host?.workspaces.get(scope.workspaceId);
  const permissions = host?.serverInfo?.permissions;
  return {
    connected: live?.connectionStatus === "online" && !!live.client && live.client === host?.client,
    authorized: workspaceAuthorized(scope, permissions, workspace),
    safeSend: host?.serverInfo?.features?.crossHostAgentSafeSend === true,
    authorityKey: JSON.stringify([
      live?.clientGeneration,
      live?.connectionEpoch,
      host?.clientGeneration,
      permissions,
      workspace?.projectId,
    ]),
  };
}

function readSourceContext(props: GitHubFeedbackProps) {
  const snapshot = props.git.snapshot;
  return {
    sourceDenied: props.git.load === "denied",
    ready:
      !props.loading &&
      props.git.load === "loaded" &&
      !props.git.pending &&
      ["open", "draft"].includes(props.data.state),
    failed: props.failed || props.git.load === "error",
    branch: snapshot?.branch ?? null,
    prBranch: props.data.headRefName ?? null,
    revision: snapshot?.head ?? null,
    stateToken: snapshot?.stateToken ?? null,
  };
}

function assignmentNotice(outcome: "blocked" | "rejected" | "unknown"): string {
  if (outcome === "unknown") return "deliveryUnknown";
  if (outcome === "rejected") return "deliveryRejected";
  return "chooseAgent";
}

export function useGitHubRepair(props: GitHubFeedbackProps) {
  const { scope, data } = props;
  const active = useRetainedPanelActive();
  useHostRuntimeSnapshot(scope.serverId);
  useSessionStore(
    useShallow((state) => {
      const session = state.sessions[scope.serverId];
      return [
        session?.agents,
        session?.workspaces,
        session?.serverInfo,
        session?.messageSubmissions,
      ];
    }),
  );
  const scopeKey = repairScopeKey(scope);
  const draft = useRepairStore((state) => state.scopes[scopeKey] ?? EMPTY_REPAIR_DRAFT);
  const edit = (change: Parameters<ReturnType<typeof useRepairStore.getState>["edit"]>[1]) =>
    useRepairStore.getState().edit(scopeKey, change);
  const evidence = useTestEvidenceStore(
    (state): TestEvidenceRecord | undefined => state.records[testEvidenceKey(scope)],
  );
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const latest = useRef({ props, active });
  latest.current = { props, active };

  const readContext = (): RepairContext => {
    const current = latest.current;
    const host = readHostContext(scope);
    return {
      scope,
      ...host,
      ...readSourceContext(current.props),
      active: mounted.current && current.active && repairScopeKey(current.props.scope) === scopeKey,
      safeSend: host.safeSend && current.props.git.load !== "unsupported",
    };
  };
  const context = readContext();
  const blocker = repairBlocker(context);
  const lifetime = useRef({ key: "", version: 0 });
  const contextKey = repairContextKey(context);
  if (lifetime.current.key !== contextKey)
    lifetime.current = { key: contextKey, version: lifetime.current.version + 1 };
  // Retained source is a draft, not permission to submit it after its originating read retires.
  const issueReadOwner = useRef<{
    client: FeedbackTaskClient;
    key: string;
    version: number;
    ready: boolean;
  } | null>(null);
  if (
    issueReadOwner.current &&
    (issueReadOwner.current.key !== contextKey ||
      issueReadOwner.current.version !== lifetime.current.version ||
      issueReadOwner.current.client !== getHostRuntimeStore().getSnapshot(scope.serverId)?.client)
  )
    issueReadOwner.current = null;
  const issueSourceCurrent = () => {
    const liveDraft = useRepairStore.getState().scopes[scopeKey] ?? EMPTY_REPAIR_DRAFT;
    const owner = issueReadOwner.current,
      liveContext = readContext();
    return (
      !liveDraft.issuesDenied &&
      liveDraft.issueReadStatus === "ready" &&
      !!owner?.ready &&
      owner.version === lifetime.current.version &&
      owner.key === repairContextKey(liveContext) &&
      owner.client === getHostRuntimeStore().getSnapshot(scope.serverId)?.client &&
      repairBlocker(liveContext) === null
    );
  };
  const reviewScope = { ...scope, project: "", computer: "" };
  const tests = useReviewTestEvidence(
    getHostRuntimeStore().getSnapshot(scope.serverId)?.client ?? null,
    reviewScope,
    context.active && context.authorized && context.connected && !props.tools,
  );
  const agents = readAgents(scope);
  const feedback = actionableFeedback(data);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const issuesState =
    !issueReadOwner.current &&
    (draft.issueReadStatus === "ready" || draft.issueReadStatus === "loading")
      ? "idle"
      : draft.issueReadStatus;

  const port = (): FeedbackTaskPort | null => {
    const client = getHostRuntimeStore().getSnapshot(scope.serverId)?.client;
    if (!client) return null;
    return {
      client,
      read: () => {
        const liveDraft = useRepairStore.getState().scopes[scopeKey] ?? EMPTY_REPAIR_DRAFT;
        return {
          context: readContext(),
          agent: readAgents(scope).find((agent) => agent.id === liveDraft.agentId) ?? null,
          items: actionableFeedback(latest.current.props.data),
          records: liveDraft.records,
        };
      },
      reserve: (items, assignment) => reserveFeedback(scopeKey, items, assignment),
      settle: (id, delivery) => settleFeedback(scopeKey, id, delivery),
      createId: randomUUID,
      now: () => new Date().toISOString(),
    };
  };

  const perform = async (
    action: (taskPort: FeedbackTaskPort, current: () => boolean) => Promise<void>,
  ) => {
    const taskPort = port(),
      initial = readContext();
    if (!taskPort || repairBlocker(initial) || pending.current) return;
    const key = repairContextKey(initial);
    const version = lifetime.current.version;
    const current = () =>
      mounted.current &&
      lifetime.current.version === version &&
      repairContextKey(readContext()) === key &&
      getHostRuntimeStore().getSnapshot(scope.serverId)?.client === taskPort.client;
    pending.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await action(taskPort, current);
    } catch {
      if (current()) setNotice("failedLoad");
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return {
    scopeKey,
    draft,
    edit,
    context,
    blocker,
    agents,
    feedback,
    evidence,
    notice,
    busy: busy || tests.busy,
    issuesState,
    issues: draft.issuesDenied ? [] : draft.issues,
    canTriage: issueSourceCurrent(),
    canAct: () => repairBlocker(readContext()) === null,
    linkRun: (itemId: string) =>
      perform(async (_taskPort, current) => {
        const before = useTestEvidenceStore.getState().records[testEvidenceKey(scope)];
        if (!before?.result?.finishedAt) {
          setNotice("runHelp");
          return;
        }
        await tests.checkContent();
        if (!current()) return;
        const record = useTestEvidenceStore.getState().records[testEvidenceKey(scope)];
        if (
          !record?.checkedAt ||
          record.checkedAt === before.checkedAt ||
          record.run.runId !== before.run.runId
        ) {
          setNotice("runHelp");
          return;
        }
        let linked = false;
        edit((value) => {
          const item = value.records[itemId];
          if (!item) return value;
          const next = linkVerification(item, record, readContext().revision ?? "");
          linked = item !== next;
          return { ...value, records: { ...value.records, [itemId]: next } };
        });
        if (!linked) setNotice("runHelp");
      }),
    confirmAssignment: (messageId: string, agentId: string) => {
      if (repairBlocker(readContext())) return;
      const reservation = useRepairStore.getState().scopes[scopeKey] ?? EMPTY_REPAIR_DRAFT;
      if (
        !(
          reservation.draftTask?.messageId === messageId &&
          reservation.draftTask.agentId === agentId &&
          reservation.draftTask.outcome === "unknown"
        ) &&
        !Object.values(reservation.records).some(
          (item) =>
            item.attempts.at(-1)?.messageId === messageId &&
            item.attempts.at(-1)?.agentId === agentId &&
            item.attempts.at(-1)?.delivery === "unknown",
        )
      )
        return;
      const live = useSessionStore.getState().sessions[scope.serverId];
      const agent = live?.agents.get(agentId);
      const messages = [
        ...(live?.agentStreamHead.get(agentId) ?? []),
        ...(live?.agentStreamTail.get(agentId) ?? []),
      ];
      if (
        agent?.workspaceId !== scope.workspaceId ||
        agent.cwd !== scope.cwd ||
        live?.agentAuthoritativeHistoryApplied.get(agentId) !== true ||
        !messages.some(
          (message) =>
            message.kind === "user_message" &&
            (message.clientMessageId === messageId || message.messageId === messageId),
        )
      ) {
        setNotice("deliveryUnknown");
        return;
      }
      settleFeedback(scopeKey, messageId, "confirmed");
      edit((value) =>
        value.draftTask?.messageId === messageId
          ? {
              ...value,
              draftTask: { ...value.draftTask, outcome: "sent" },
            }
          : value,
      );
    },
    prepareAnotherDraft: () => {
      if (repairBlocker(readContext())) return;
      edit((value) =>
        value.draftTask && ["sent", "rejected"].includes(value.draftTask.outcome)
          ? {
              ...value,
              draftTaskHistory: [...value.draftTaskHistory, value.draftTask],
              draftTask: null,
            }
          : value,
      );
    },
    assign: () =>
      perform(async (taskPort, current) => {
        const { items, records } = taskPort.read();
        const outcome = await assignFeedback(
          taskPort,
          selectFeedback(items, records, draft.selected).map((item) => item.id),
        );
        if (current() && outcome !== "sent") setNotice(assignmentNotice(outcome));
      }),
    loadIssues: () =>
      perform(async (taskPort, current) => {
        if (!(useRepairStore.getState().scopes[scopeKey] ?? EMPTY_REPAIR_DRAFT).toolsEnabled)
          return;
        const client = getHostRuntimeStore().getSnapshot(scope.serverId)?.client;
        if (!client || client !== taskPort.client) return;
        const owner = {
          client: taskPort.client,
          key: repairContextKey(readContext()),
          version: lifetime.current.version,
          ready: false,
        };
        issueReadOwner.current = owner;
        edit((value) => ({ ...value, issueReadStatus: "loading" }));
        const result = await loadTriageIssues(client, scope.cwd, scope.prUrl);
        if (!current() || issueReadOwner.current !== owner) return;
        owner.ready = result.status === "ready";
        edit((value) => ({
          ...value,
          issueReadStatus: result.status,
          issuesDenied:
            result.status === "ready" ? false : result.status === "denied" || value.issuesDenied,
          ...(result.status === "ready" ? { issues: result.items } : {}),
        }));
      }),
    draftTask: (kind: "review" | "triage") =>
      perform(async (taskPort, current) => {
        const liveDraft = useRepairStore.getState().scopes[scopeKey] ?? EMPTY_REPAIR_DRAFT;
        if (!liveDraft.toolsEnabled || liveDraft.draftTask) return;
        if (kind === "triage" && !issueSourceCurrent()) {
          setNotice("issuesNeedRefresh");
          return;
        }
        const items =
          kind === "review"
            ? [
                {
                  id: "pr",
                  kind: "comment" as const,
                  label: data.title,
                  body: "Inspect the PR diff and existing review context through the authorized source owner.",
                  url: data.url,
                },
              ]
            : liveDraft.issues.filter((item) => liveDraft.selectedIssues.includes(item.id));
        if (!items.length) return;
        // Reserve synchronously, including across component remounts. Unknown sends have no automatic retry.
        const messageId = taskPort.createId();
        edit((value) => ({
          ...value,
          draftTask: { messageId, agentId: value.agentId ?? "", outcome: "pending" },
        }));
        const result = await sendDraftTask(taskPort, items, kind, messageId);
        edit((value) =>
          value.draftTask?.messageId !== messageId
            ? value
            : {
                ...value,
                draftTask:
                  result.outcome === "blocked"
                    ? null
                    : {
                        messageId,
                        agentId: result.agentId!,
                        outcome: result.outcome,
                      },
              },
        );
        if (current() && (result.outcome === "unknown" || result.outcome === "rejected"))
          setNotice(result.outcome === "rejected" ? "deliveryRejected" : "deliveryUnknown");
      }),
  };
}
