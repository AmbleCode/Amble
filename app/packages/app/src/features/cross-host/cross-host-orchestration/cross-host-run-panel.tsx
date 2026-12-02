import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import type { TFunction } from "i18next";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { Field } from "@/components/ui/form-field";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { EditingTextInput as TextInput } from "@/components/ui/text-input";
import { useToast } from "@/contexts/toast-api-context";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import type { OrchestrationModelRef } from "@getpaseo/protocol/messages";
import type {
  OrchestrateFooter,
  OrchestratePanelProps,
} from "@/features/cross-host/orchestrate/types";
import {
  preflightCrossHostConflicts,
  type CrossHostConflict,
  type CrossHostConflictWorkspace,
} from "./conflicts";
import { MAX_CROSS_HOST_WORKERS } from "./dispatch";
import type {
  CrossHostDelegationContext,
  CrossHostDispatchResult,
  CrossHostWorkspaceRef,
} from "./dispatch";
import type { CrossHostDispatchOutcome } from "./use-cross-host-dispatch";
import { requireCrossHostToolAccess, crossHostToolAccessFailure } from "./use-cross-host-dispatch";
import {
  CrossHostRunConflictWarning,
  CrossHostRunPlanReview,
  CrossHostRunResults,
} from "./cross-host-run-results";
import { CrossHostTargetsEditor, CROSS_HOST_NESTED_ROW_INSET } from "./cross-host-targets-editor";
import {
  createCrossHostTaskId,
  CROSS_HOST_TASK_COPY,
  describeCrossHostPlanFailure,
  resolveCrossHostMainModel,
  resolveCrossHostPlannerAvailability,
  resolveCrossHostPrimaryLabel,
  resolveCrossHostRunAssignments,
  resolveCrossHostRunBlocker,
  resolveCrossHostRunIdentity,
  resolveCrossHostRunReadiness,
  type CrossHostSplitMode,
} from "./cross-host-run-readiness";
import {
  requestOrchestratorAssignments,
  type CrossHostPlanHostDescriptor,
} from "./orchestrator-plan";
import {
  formatCrossHostModelRef,
  type CrossHostDelegationAssignment,
  type CrossHostDeviceContext,
} from "./plan";
import { useCrossHostOrchestration } from "./store";
import type { CrossHostTarget } from "./types";
import { loadCrossHostWorkerResults, type CrossHostWorkerResult } from "./worker-results";
import { resolveOrchestratorClient, useCrossHostDispatch } from "./use-cross-host-dispatch";
import { useCrossHostApproval } from "./use-cross-host-approval";

export interface CrossHostRunPanelProps extends OrchestratePanelProps {
  /**
   * Required here, unlike the shared panel contract: this panel always has to
   * decide whether to dispatch, and Settings passes an explicit `null` because
   * it has no chat to lose attachments from.
   */
  attachmentsUnsupportedReason: string | null;
  /** Settings limits a run to the hosts this client has already approved. */
  eligibleServerIds?: readonly string[];
  /**
   * Opening snapshot only; a later parent render cannot replace an edited draft.
   * The composer's Orchestrate action plans by default; Settings opens the
   * broadcast, which is what that entry has always offered.
   */
  initialPlanningMode?: CrossHostSplitMode;
  /**
   * Whether this panel draws the Task field. The Orchestrate sheet owns one
   * shared field above the panel, so it turns this off; Settings' sheet has no
   * field of its own and leaves it on. Rendering both is a duplicate field
   * holding the same text.
   */
  showTaskField?: boolean;
}

interface WorkspaceOption {
  id: string;
  name: string;
  cwd: string;
  project: string | null;
  branch: string | null;
  remoteUrl: string | null;
}

interface PlannerHostOption {
  serverId: string;
  displayName: string;
}

const COPY = CROSS_HOST_TASK_COPY;
const EMPTY_WORKSPACE_OPTIONS: WorkspaceOption[] = [];

function approvalHelp(hasConfig: boolean, peerEnabled: boolean): string {
  if (!hasConfig) return "Connect this computer to check device access.";
  if (!peerEnabled)
    return "Updated hosts use their access policy. For older hosts, enable Connected computers and approve the peer connection.";
  return "Device access could not be checked. Reconnect this computer, then try again.";
}

function selectDraft<T>(draft: T | null, stored: T): T {
  return draft ?? stored;
}

interface InputReview<T> {
  inputKey: string;
  value: T;
}

function currentReviewValue<T>(review: InputReview<T> | null, inputKey: string): T | null {
  if (!review || review.inputKey !== inputKey) return null;
  return review.value;
}

function hasDraftChanges(targets: unknown, planner: unknown): boolean {
  return targets !== null || planner !== null;
}

function buildWorkspaceOptions(
  descriptors: ReadonlyMap<string, WorkspaceDescriptor> | undefined,
): WorkspaceOption[] {
  if (!descriptors) return EMPTY_WORKSPACE_OPTIONS;
  return Array.from(descriptors.values()).map((workspace) => ({
    id: workspace.id,
    name: workspace.title?.trim() || workspace.name,
    cwd: workspace.workspaceDirectory,
    project: workspace.projectCustomName?.trim() || workspace.projectDisplayName || null,
    branch: workspace.gitRuntime?.currentBranch?.trim() || null,
    remoteUrl: workspace.gitRuntime?.remoteUrl?.trim() || null,
  }));
}

function buildDisplayNameMap(
  hosts: readonly { serverId: string; label?: string | null; hostname?: string | null }[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const host of hosts) map.set(host.serverId, hostDisplayName(host));
  return map;
}

/**
 * "Across computers": one computer reads the task and plans, then each selected
 * computer runs its part with its own models and workspace. The shell owns the
 * task text and the footer layout; this panel owns the run's draft, the reviewed
 * plan, consent re-checks, the conflict preflight and the dispatch lifecycle.
 * Every authorization decision stays with the host that runs the agent.
 */
export function CrossHostRunPanel({
  primaryServerId,
  workspaceId,
  task,
  onTaskChange,
  attachmentsUnsupportedReason,
  renderFooter,
  eligibleServerIds,
  initialPlanningMode = "orchestrate",
  showTaskField = true,
}: CrossHostRunPanelProps): ReactElement {
  const { t } = useTranslation();
  const {
    registeredHosts,
    serverIds,
    statuses,
    policyEligibleIds,
    primaryConfig,
    approvedServerIds,
    approvalUnavailable,
    refreshApproved,
    eligibleOnlineIds,
  } = useCrossHostApproval(primaryServerId, eligibleServerIds);
  const {
    targets: storedTargets,
    orchestratorHost,
    setOrchestratorHost,
    setTargets,
  } = useCrossHostOrchestration(primaryServerId);
  const hosts = useMemo(
    () =>
      registeredHosts.filter(
        (host) =>
          host.serverId === primaryServerId ||
          host.serverId === orchestratorHost ||
          storedTargets.some((target) => target.serverId === host.serverId) ||
          approvedServerIds.includes(host.serverId) ||
          policyEligibleIds.includes(host.serverId),
      ),
    [
      registeredHosts,
      primaryServerId,
      orchestratorHost,
      storedTargets,
      approvedServerIds,
      policyEligibleIds,
    ],
  );
  const connectedServerIds = useMemo(
    () => new Set(serverIds.filter((serverId) => statuses.get(serverId) === "online")),
    [serverIds, statuses],
  );
  const displayNameByServer = useMemo(() => buildDisplayNameMap(hosts), [hosts]);
  const toast = useToast();
  const sessions = useSessionStore((state) => state.sessions);
  const [draftTargets, setDraftTargets] = useState<CrossHostTarget[] | null>(null);
  const [draftPlannerServerId, setDraftPlannerServerId] = useState<string | null>(null);
  const [mainModelByHost, setMainModelByHost] = useState<Record<string, OrchestrationModelRef>>({});
  const allTargets = selectDraft(draftTargets, storedTargets);
  const targets = allTargets;
  const visibleTargetIds = useMemo(
    () => [...new Set([...eligibleOnlineIds, ...targets.map((target) => target.serverId)])],
    [eligibleOnlineIds, targets],
  );
  const orchestratorHostSelection = selectDraft(draftPlannerServerId, orchestratorHost);
  const plannerServerId = orchestratorHostSelection;
  const { config: plannerConfig } = useDaemonConfig(plannerServerId);
  const plannerSnapshot = useProvidersSnapshot(plannerServerId, {
    enabled: connectedServerIds.has(plannerServerId),
  });
  const plannerProviders = useMemo(
    () =>
      buildSelectableProviderSelectorProviders(plannerSnapshot.entries, {
        selectedProvider: null,
      }),
    [plannerSnapshot.entries],
  );
  const orchestratorRef = resolveCrossHostMainModel(
    mainModelByHost[plannerServerId],
    plannerConfig?.orchestration?.orchestrator,
  );
  const { canChooseOrchestrator, planningStatusText, mainModelUnavailable } =
    resolveCrossHostPlannerAvailability({
      plannerServerId,
      primaryServerId,
      connectedServerIds,
      eligibleOnlineIds,
      enabled: plannerConfig?.orchestration?.enabled === true,
      selectedMainModel: mainModelByHost[plannerServerId],
      orchestratorRef,
      providerEntries: plannerSnapshot.entries,
      isLoadingProviders: plannerSnapshot.isLoading,
      t,
    });
  const [selectedByServer, setSelectedByServer] = useState<Record<string, string>>(() =>
    workspaceId ? { [primaryServerId]: workspaceId } : {},
  );
  const [planningMode, setPlanningMode] = useState<CrossHostSplitMode>(initialPlanningMode);
  const [reviewedPlan, setReviewedPlan] = useState<InputReview<
    CrossHostDelegationAssignment[]
  > | null>(null);
  const [planFailure, setPlanFailure] = useState<InputReview<string> | null>(null);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isPreflighting, setIsPreflighting] = useState(false);
  const actionInFlight = useRef(false);
  const currentInputKey = useRef<string | null>(null);
  const [conflictReview, setConflictReview] = useState<InputReview<CrossHostConflict[]> | null>(
    null,
  );
  const [workerResults, setWorkerResults] = useState<CrossHostWorkerResult[] | null>(null);
  const [runIdentity, setRunIdentity] = useState<{ inputKey: string; taskId: string } | null>(null);
  const { state, run } = useCrossHostDispatch();
  const effectivePlanningMode = planningMode;

  const workspaceHostIds = useMemo(
    () =>
      Array.from(
        new Set([primaryServerId, plannerServerId, ...targets.map((target) => target.serverId)]),
      ),
    [primaryServerId, plannerServerId, targets],
  );

  const workspacesByServer = useMemo(() => {
    const map = new Map<string, WorkspaceOption[]>();
    for (const serverId of workspaceHostIds) {
      map.set(serverId, buildWorkspaceOptions(sessions[serverId]?.workspaces));
    }
    return map;
  }, [sessions, workspaceHostIds]);

  const plannerWorkspaces = useMemo(
    () => workspacesByServer.get(plannerServerId) ?? EMPTY_WORKSPACE_OPTIONS,
    [workspacesByServer, plannerServerId],
  );
  const plannerWorkspace = useMemo(
    () =>
      plannerWorkspaces.find((workspace) => workspace.id === selectedByServer[plannerServerId]) ??
      null,
    [plannerWorkspaces, selectedByServer, plannerServerId],
  );
  const plannerHostOptions = useMemo(
    () =>
      hosts
        .filter(
          (host) =>
            host.serverId === plannerServerId ||
            host.serverId === primaryServerId ||
            eligibleOnlineIds.includes(host.serverId),
        )
        .map((host) => ({
          serverId: host.serverId,
          displayName: displayNameByServer.get(host.serverId) ?? host.serverId,
        })),
    [hosts, plannerServerId, primaryServerId, eligibleOnlineIds, displayNameByServer],
  );

  const workspaceByServer = useMemo(() => {
    const map = new Map<string, CrossHostWorkspaceRef | undefined>();
    for (const target of targets) {
      const list = workspacesByServer.get(target.serverId) ?? [];
      const selectedId = selectedByServer[target.serverId];
      const workspace = list.find((entry) => entry.id === selectedId);
      map.set(target.serverId, workspace ? { id: workspace.id, cwd: workspace.cwd } : undefined);
    }
    return map;
  }, [targets, workspacesByServer, selectedByServer]);

  const platformByServer = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const host of hosts) map.set(host.serverId, host.platform ?? null);
    return map;
  }, [hosts]);

  const conflictWorkspaceByServer = useMemo(() => {
    const map = new Map<string, CrossHostConflictWorkspace | undefined>();
    for (const target of targets) {
      const list = workspacesByServer.get(target.serverId) ?? EMPTY_WORKSPACE_OPTIONS;
      const selected = list.find((entry) => entry.id === selectedByServer[target.serverId]);
      map.set(
        target.serverId,
        selected
          ? { cwd: selected.cwd, remoteUrl: selected.remoteUrl, branch: selected.branch }
          : undefined,
      );
    }
    return map;
  }, [targets, workspacesByServer, selectedByServer]);

  const mainContext = useMemo<CrossHostDeviceContext>(() => {
    const serverId = effectivePlanningMode === "orchestrate" ? plannerServerId : primaryServerId;
    const workspace = (workspacesByServer.get(serverId) ?? []).find(
      (entry) => entry.id === selectedByServer[serverId],
    );
    return {
      serverId,
      displayName: displayNameByServer.get(serverId) ?? serverId,
      platform: platformByServer.get(serverId) ?? null,
      project: workspace?.project ?? null,
      workspace: workspace?.name ?? null,
      branch: workspace?.branch ?? null,
    };
  }, [
    effectivePlanningMode,
    plannerServerId,
    primaryServerId,
    workspacesByServer,
    selectedByServer,
    displayNameByServer,
    platformByServer,
  ]);

  const contextByServer = useMemo(() => {
    const map = new Map<string, CrossHostDelegationContext>();
    for (const target of targets) {
      const list = workspacesByServer.get(target.serverId) ?? EMPTY_WORKSPACE_OPTIONS;
      const workspace =
        list.find((entry) => entry.id === selectedByServer[target.serverId]) ?? null;
      map.set(target.serverId, {
        main: mainContext,
        device: {
          serverId: target.serverId,
          displayName: displayNameByServer.get(target.serverId) ?? target.serverId,
          platform: platformByServer.get(target.serverId) ?? null,
          project: workspace?.project ?? null,
          workspace: workspace?.name ?? null,
          branch: workspace?.branch ?? null,
        },
      });
    }
    return map;
  }, [
    targets,
    workspacesByServer,
    selectedByServer,
    displayNameByServer,
    platformByServer,
    mainContext,
  ]);

  const handleSelectWorkspace = useCallback((serverId: string, nextWorkspaceId: string) => {
    setSelectedByServer((current) => ({ ...current, [serverId]: nextWorkspaceId }));
  }, []);

  const handleSplitModeChange = useCallback((next: CrossHostSplitMode) => {
    setPlanningMode(next);
    setReviewedPlan(null);
    setPlanFailure(null);
  }, []);

  const handleMainModelChange = useCallback(
    (provider: OrchestrationModelRef["provider"], model: string) => {
      setMainModelByHost((current) => ({ ...current, [plannerServerId]: { provider, model } }));
      setReviewedPlan(null);
      setPlanFailure(null);
    },
    [plannerServerId],
  );

  const handleTaskChange = useCallback(
    (text: string) => {
      onTaskChange(text);
      setReviewedPlan(null);
      setPlanFailure(null);
    },
    [onTaskChange],
  );

  const buildPlanHosts = useCallback(
    (): CrossHostPlanHostDescriptor[] =>
      targets.map((target) => {
        const device = contextByServer.get(target.serverId)?.device;
        return {
          serverId: target.serverId,
          displayName:
            device?.displayName ?? displayNameByServer.get(target.serverId) ?? target.serverId,
          platform: device?.platform ?? null,
          project: device?.project ?? null,
          workspace: device?.workspace ?? null,
          branch: device?.branch ?? null,
          models: target.models,
        };
      }),
    [targets, contextByServer, displayNameByServer],
  );

  // Bind approval to the actual request values, not to store object identity:
  // host snapshots can refresh without changing the user's plan inputs.
  const inputKey = JSON.stringify({
    task: task.trim(),
    mode: effectivePlanningMode,
    plannerServerId,
    orchestratorRef,
    plannerWorkspace,
    mainContext,
    hosts: buildPlanHosts(),
    workspaces: Array.from(workspaceByServer),
  });
  useLayoutEffect(() => {
    currentInputKey.current = inputKey;
    setRunIdentity((current) => (current?.inputKey === inputKey ? current : null));
    return () => {
      currentInputKey.current = null;
    };
  }, [inputKey]);
  const plannedAssignments = currentReviewValue(reviewedPlan, inputKey);
  const orchestratorError = currentReviewValue(planFailure, inputKey);
  const pendingConflicts = currentReviewValue(conflictReview, inputKey);

  const handlePlan = useCallback(() => {
    const prompt = task.trim();
    if (
      !prompt ||
      !canChooseOrchestrator ||
      !orchestratorRef ||
      mainModelUnavailable ||
      actionInFlight.current
    )
      return;
    void (async () => {
      setPlanFailure(null);
      actionInFlight.current = true;
      setIsPlanning(true);
      try {
        await requireCrossHostToolAccess(primaryServerId);
        if (currentInputKey.current !== inputKey) return;
        const approved = await refreshApproved();
        if (
          !approved ||
          targets.some((target) => !approved.includes(target.serverId)) ||
          (plannerServerId !== primaryServerId && !approved.includes(plannerServerId))
        ) {
          setPlanFailure({ inputKey, value: t("settings.host.peerConsent.failed") });
          return;
        }
        const client = resolveOrchestratorClient(plannerServerId);
        if (!client) {
          setPlanFailure({ inputKey, value: t(`${COPY}.orchestratorUnavailable`) });
          return;
        }
        if (!plannerWorkspace) {
          setPlanFailure({ inputKey, value: t(`${COPY}.orchestratorWorkspaceRequired`) });
          return;
        }
        const result = await requestOrchestratorAssignments({
          client,
          task: prompt,
          hosts: buildPlanHosts(),
          main: mainContext,
          orchestrator: { provider: orchestratorRef.provider, model: orchestratorRef.model },
          workspace: { id: plannerWorkspace.id, cwd: plannerWorkspace.cwd },
          clientMessageId: `cross-host-plan:${createCrossHostTaskId()}`,
        });
        if (currentInputKey.current !== inputKey) return;
        if (result.status !== "parsed") {
          setPlanFailure({ inputKey, value: describeCrossHostPlanFailure(result, t) });
          return;
        }
        setReviewedPlan({ inputKey, value: result.assignments });
      } catch (error) {
        if (currentInputKey.current === inputKey)
          setPlanFailure({
            inputKey,
            value: crossHostToolAccessFailure(error),
          });
      } finally {
        actionInFlight.current = false;
        setIsPlanning(false);
      }
    })();
  }, [
    task,
    targets,
    primaryServerId,
    refreshApproved,
    orchestratorRef,
    canChooseOrchestrator,
    mainModelUnavailable,
    plannerServerId,
    plannerWorkspace,
    buildPlanHosts,
    mainContext,
    inputKey,
    t,
  ]);

  const handleClearPlan = useCallback(() => {
    setReviewedPlan(null);
    setPlanFailure(null);
  }, []);

  const dispatchRun = useCallback(
    async (acknowledged: boolean) => {
      const prompt = task.trim();
      if (!prompt || actionInFlight.current) return;
      actionInFlight.current = true;
      setIsPreflighting(true);
      try {
        await requireCrossHostToolAccess(primaryServerId);
        if (currentInputKey.current !== inputKey) return;
        const conflicts = await preflightCrossHostConflicts({
          serverIds: targets.map((target) => target.serverId),
          workspaceByServer: conflictWorkspaceByServer,
          resolveClient: (serverId) => getHostRuntimeStore().getClient(serverId),
        });
        if (currentInputKey.current !== inputKey) return;
        const approved = await refreshApproved();
        if (!approved || targets.some((target) => !approved.includes(target.serverId))) {
          toast.error(t("settings.host.peerConsent.failed"));
          return;
        }
        if (currentInputKey.current !== inputKey) return;
        if (conflicts.length > 0 && !acknowledged) {
          setConflictReview({ inputKey, value: conflicts });
          return;
        }
        setConflictReview(null);
        const assignments = resolveCrossHostRunAssignments(
          effectivePlanningMode,
          plannedAssignments,
          targets,
          prompt,
        );
        const identity = resolveCrossHostRunIdentity(runIdentity, inputKey);
        setRunIdentity(identity);
        const outcome = await run({
          taskId: identity.taskId,
          assignments,
          targets,
          connectedServerIds,
          workspaceByServer,
          contextByServer,
          ...(acknowledged ? { acknowledgePeerConflicts: true } : {}),
        });
        if (outcome.results.some((result) => result.status === "failed")) {
          toast.error(t(`${COPY}.workerDropped`));
        }
      } catch (error) {
        if (currentInputKey.current === inputKey) toast.error(crossHostToolAccessFailure(error));
      } finally {
        actionInFlight.current = false;
        setIsPreflighting(false);
      }
    },
    [
      task,
      refreshApproved,
      targets,
      conflictWorkspaceByServer,
      primaryServerId,
      effectivePlanningMode,
      plannedAssignments,
      run,
      connectedServerIds,
      workspaceByServer,
      contextByServer,
      inputKey,
      runIdentity,
      toast,
      t,
    ],
  );

  const handlePrimaryAction = useCallback(() => {
    if (
      effectivePlanningMode === "orchestrate" &&
      (!plannedAssignments || plannedAssignments.length === 0)
    ) {
      handlePlan();
      return;
    }
    void dispatchRun(false);
  }, [effectivePlanningMode, plannedAssignments, handlePlan, dispatchRun]);

  const handleConfirmConflicts = useCallback(() => {
    setConflictReview(null);
    void dispatchRun(true);
  }, [dispatchRun]);

  const handleCancelConflicts = useCallback(() => setConflictReview(null), []);

  const handleNewRun = useCallback(() => {
    setRunIdentity(null);
    setReviewedPlan(null);
    setPlanFailure(null);
    setWorkerResults(null);
  }, []);

  const isDraftDirty = hasDraftChanges(draftTargets, draftPlannerServerId);
  const handleSaveAsDefault = useCallback(() => {
    setTargets(targets);
    if (draftPlannerServerId !== null) setOrchestratorHost(draftPlannerServerId);
    setDraftTargets(null);
    setDraftPlannerServerId(null);
  }, [setTargets, setOrchestratorHost, targets, draftPlannerServerId]);

  const handleRefreshResults = useCallback(async () => {
    if (state.status !== "done") return;
    const workers = state.results
      .filter(
        (result): result is Extract<CrossHostDispatchResult, { status: "dispatched" }> =>
          result.status === "dispatched",
      )
      .map((result) => ({
        serverId: result.serverId,
        agentId: result.agentId,
        cwd: workspaceByServer.get(result.serverId)?.cwd ?? null,
      }));
    const results = await loadCrossHostWorkerResults({
      workers,
      resolveClient: (serverId) => getHostRuntimeStore().getClient(serverId),
    });
    setWorkerResults(results);
  }, [state, workspaceByServer]);

  const { currentRunDone, isComplete, workerCount, canRun, isRunning } =
    resolveCrossHostRunReadiness({
      state,
      runIdentity,
      inputKey,
      targets,
      eligibleOnlineIds,
      mode: effectivePlanningMode,
      canChooseOrchestrator,
      orchestratorRef,
      mainModelUnavailable,
      hasTask: task.trim().length > 0,
      isPreflighting,
      isPlanning,
    });
  const hasPlan = plannedAssignments !== null && plannedAssignments.length > 0;
  const isOrchestrate = effectivePlanningMode === "orchestrate";
  const isOverWorkerLimit = workerCount > MAX_CROSS_HOST_WORKERS;
  // The same set the editor offers: a saved but no longer approved computer stays
  // visible and selectable, so an empty run is always distinguishable from a run
  // with nothing to send.
  const hasComputers = useMemo(
    () =>
      registeredHosts.some(
        (host) => host.serverId !== primaryServerId && visibleTargetIds.includes(host.serverId),
      ),
    [registeredHosts, primaryServerId, visibleTargetIds],
  );
  const isCoordinatorAlsoWorker = targets.some((target) => target.serverId === plannerServerId);
  const runLabel = resolveCrossHostPrimaryLabel(
    {
      isPlanning,
      isRunning,
      isComplete,
      isRetry: currentRunDone && !isComplete,
      isOrchestrate,
      hasPlan,
      targetCount: targets.length,
    },
    t,
  );
  const disabledReason = resolveCrossHostRunBlocker(
    {
      canRun,
      attachmentsUnsupportedReason,
      readiness: {
        isComplete,
        hasComputers,
        targetCount: targets.length,
        hasTask: task.trim().length > 0,
        isOverWorkerLimit,
        hasIneligibleTarget: targets.some((target) => !eligibleOnlineIds.includes(target.serverId)),
        isOrchestrate,
        planningStatusText: isOrchestrate ? planningStatusText : null,
        hasCoordinatorModel: orchestratorRef !== null,
        coordinatorModelUnavailable: mainModelUnavailable,
      },
    },
    t,
  );

  const coordinator = useMemo<CrossHostCoordinatorGroupProps["coordinator"]>(
    () => ({
      serverId: plannerServerId,
      displayName: displayNameByServer.get(plannerServerId) ?? plannerServerId,
      hosts: plannerHostOptions,
      onHostChange: setDraftPlannerServerId,
      model: orchestratorRef,
      modelUnavailable: mainModelUnavailable,
      modelProviders: plannerProviders,
      canChoose: canChooseOrchestrator,
      onModelChange: handleMainModelChange,
      workspaces: plannerWorkspaces,
      selectedWorkspaceId: selectedByServer[plannerServerId] ?? null,
      onSelectWorkspace: handleSelectWorkspace,
      // A computer that is also turned on below owns its own workspace row, so
      // the same workspace is never editable from two places at once.
      showWorkspaceRow: !isCoordinatorAlsoWorker,
    }),
    [
      plannerServerId,
      displayNameByServer,
      plannerHostOptions,
      orchestratorRef,
      mainModelUnavailable,
      plannerProviders,
      canChooseOrchestrator,
      handleMainModelChange,
      plannerWorkspaces,
      selectedByServer,
      handleSelectWorkspace,
      isCoordinatorAlsoWorker,
    ],
  );

  const renderTargetWorkspace = useCallback(
    (serverId: string) => (
      <CrossHostWorkspaceRow
        serverId={serverId}
        title={t(`${COPY}.workspaceLabel`)}
        accessibilityLabel={t("settings.host.modelOrchestration.crossHost.workspaceOn", {
          host: displayNameByServer.get(serverId) ?? serverId,
        })}
        workspaces={workspacesByServer.get(serverId) ?? EMPTY_WORKSPACE_OPTIONS}
        selectedId={selectedByServer[serverId] ?? null}
        onSelect={handleSelectWorkspace}
        indented
      />
    ),
    [workspacesByServer, selectedByServer, displayNameByServer, handleSelectWorkspace, t],
  );

  const footer = useMemo<OrchestrateFooter>(
    () => ({
      primaryLabel: runLabel,
      onPrimary: handlePrimaryAction,
      // A non-null reason is exactly a blocked run, so the attachment case is
      // covered without a second readiness expression.
      primaryDisabled: disabledReason !== null,
      disabledReason,
      busy: isRunning,
      secondary: isDraftDirty
        ? {
            label: t(`${COPY}.saveToSettings`),
            onPress: handleSaveAsDefault,
            testID: "cross-host-save-settings",
          }
        : null,
      extra: (
        <>
          {hasPlan ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={handleClearPlan}
              testID="cross-host-clear-plan"
            >
              {t(`${COPY}.clearPlan`)}
            </Button>
          ) : null}
          {currentRunDone ? (
            <Button variant="ghost" size="sm" onPress={handleNewRun} testID="cross-host-new-run">
              {t(`${COPY}.newRun`)}
            </Button>
          ) : null}
        </>
      ),
    }),
    [
      runLabel,
      handlePrimaryAction,
      disabledReason,
      isRunning,
      isDraftDirty,
      t,
      handleSaveAsDefault,
      hasPlan,
      handleClearPlan,
      currentRunDone,
      handleNewRun,
    ],
  );

  return (
    <View style={styles.content}>
      {approvalUnavailable && policyEligibleIds.length === 0 ? (
        <Text style={styles.hint} testID="cross-host-approval-unavailable">
          {approvalHelp(!!primaryConfig, primaryConfig?.features?.peerCoordination === true)}
        </Text>
      ) : null}
      {showTaskField ? (
        <Field label={t(`${COPY}.taskLabel`)}>
          <View style={styles.taskSurface}>
            <TextInput
              initialValue={task}
              onChangeText={handleTaskChange}
              placeholder={t(`${COPY}.taskPlaceholder`)}
              placeholderTextColor={styles.taskPlaceholder.color}
              multiline
              numberOfLines={4}
              autoCorrect={false}
              style={styles.taskInput}
              accessibilityLabel={t(`${COPY}.taskLabel`)}
              testID="cross-host-task-input"
            />
          </View>
        </Field>
      ) : null}

      <CrossHostCoordinatorGroup
        mode={effectivePlanningMode}
        onModeChange={handleSplitModeChange}
        statusText={isOrchestrate ? planningStatusText : null}
        coordinator={coordinator}
      />

      <CrossHostComputersGroup
        hasComputers={hasComputers}
        primaryServerId={primaryServerId}
        visibleTargetIds={visibleTargetIds}
        selectableServerIds={eligibleOnlineIds}
        targets={targets}
        disabled={isRunning}
        onTargetsChange={setDraftTargets}
        coordinatorServerId={isOrchestrate ? plannerServerId : null}
        renderTargetExtras={renderTargetWorkspace}
        workerCount={workerCount}
        isOverWorkerLimit={isOverWorkerLimit}
      />

      <CrossHostRunOutcome
        assignments={plannedAssignments}
        error={orchestratorError}
        conflicts={pendingConflicts}
        outcome={currentRunDone && state.status === "done" ? state : null}
        workerResults={workerResults}
        displayNameByServer={displayNameByServer}
        onCancelConflicts={handleCancelConflicts}
        onConfirmConflicts={handleConfirmConflicts}
        onRefreshResults={handleRefreshResults}
      />
      {renderFooter(footer)}
    </View>
  );
}

function splitModeOptions(t: TFunction): SegmentedControlOption<CrossHostSplitMode>[] {
  return [
    {
      value: "orchestrate",
      label: t(`${COPY}.splitOrchestrate`),
      testID: "cross-host-split-orchestrate",
    },
    {
      value: "broadcast",
      label: t(`${COPY}.splitBroadcast`),
      testID: "cross-host-split-broadcast",
    },
  ];
}

/**
 * What the run produced or is waiting on: a reviewed plan, a planning failure, a
 * claim warning, and the workers' results. Each appears only when it exists, in
 * the order the run reaches it.
 */
function CrossHostRunOutcome({
  assignments,
  error,
  conflicts,
  outcome,
  workerResults,
  displayNameByServer,
  onCancelConflicts,
  onConfirmConflicts,
  onRefreshResults,
}: {
  assignments: readonly CrossHostDelegationAssignment[] | null;
  error: string | null;
  conflicts: readonly CrossHostConflict[] | null;
  outcome: CrossHostDispatchOutcome | null;
  workerResults: readonly CrossHostWorkerResult[] | null;
  displayNameByServer: Map<string, string>;
  onCancelConflicts: () => void;
  onConfirmConflicts: () => void;
  onRefreshResults: () => void;
}): ReactElement | null {
  if (!assignments && !error && !conflicts && !outcome) return null;
  return (
    <>
      {assignments ? (
        <CrossHostRunPlanReview
          assignments={assignments}
          displayNameByServer={displayNameByServer}
        />
      ) : null}
      {error ? (
        <Text style={styles.errorText} testID="cross-host-orchestrator-error">
          {error}
        </Text>
      ) : null}
      {conflicts ? (
        <CrossHostRunConflictWarning
          conflicts={conflicts}
          displayNameByServer={displayNameByServer}
          onCancel={onCancelConflicts}
          onConfirm={onConfirmConflicts}
        />
      ) : null}
      {outcome ? (
        <CrossHostRunResults
          results={outcome.results}
          problems={outcome.problems}
          displayNameByServer={displayNameByServer}
          workerResults={workerResults}
          onRefreshResults={onRefreshResults}
        />
      ) : null}
    </>
  );
}

interface CrossHostCoordinatorGroupProps {
  mode: CrossHostSplitMode;
  onModeChange: (mode: CrossHostSplitMode) => void;
  /** Why the chosen coordinator cannot plan yet, or null when it can. */
  statusText: string | null;
  coordinator: {
    serverId: string;
    displayName: string;
    hosts: readonly PlannerHostOption[];
    onHostChange: (serverId: string) => void;
    model: OrchestrationModelRef | null;
    modelUnavailable: boolean;
    modelProviders: ReturnType<typeof buildSelectableProviderSelectorProviders>;
    canChoose: boolean;
    onModelChange: (provider: OrchestrationModelRef["provider"], model: string) => void;
    workspaces: readonly WorkspaceOption[];
    selectedWorkspaceId: string | null;
    onSelectWorkspace: (serverId: string, workspaceId: string) => void;
    showWorkspaceRow: boolean;
  };
}

/**
 * Who reads the task and how the work is split. A broadcast has no coordinator to
 * configure, so its rows hide while their drafts stay in the panel's state.
 */
function CrossHostCoordinatorGroup({
  mode,
  onModeChange,
  statusText,
  coordinator,
}: CrossHostCoordinatorGroupProps): ReactElement {
  const { t } = useTranslation();
  const isOrchestrate = mode === "orchestrate";
  return (
    <View style={styles.group}>
      <View style={styles.groupHeader}>
        <Text style={settingsStyles.sectionHeaderTitle}>{t(`${COPY}.coordinatorGroupTitle`)}</Text>
        <Text style={styles.hint}>
          {isOrchestrate ? t(`${COPY}.planningHint`) : t(`${COPY}.broadcastHint`)}
        </Text>
      </View>
      <View style={styles.splitRow}>
        <Text style={[styles.rowTitle, styles.splitLabel]} numberOfLines={1}>
          {t(`${COPY}.planningTitle`)}
        </Text>
        <SegmentedControl<CrossHostSplitMode>
          size="sm"
          value={mode}
          onValueChange={onModeChange}
          options={splitModeOptions(t)}
        />
      </View>
      {isOrchestrate ? (
        <>
          {statusText ? (
            <Text style={styles.hint} testID="cross-host-planner-status">
              {statusText}
            </Text>
          ) : null}
          <View style={styles.row}>
            <View style={styles.rowLabel}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {t(`${COPY}.orchestratorHostLabel`)}
              </Text>
              <Text style={styles.hint}>{t(`${COPY}.orchestratorHostHint`)}</Text>
            </View>
            <DropdownMenu>
              <View style={styles.controlSlot}>
                <DropdownTrigger
                  accessibilityRole="button"
                  accessibilityLabel={`${t(`${COPY}.orchestratorHostLabel`)}: ${coordinator.displayName}`}
                  testID="cross-host-planner-host-trigger"
                >
                  {coordinator.displayName}
                </DropdownTrigger>
              </View>
              <DropdownMenuContent side="bottom" align="end" width={260}>
                {coordinator.hosts.map((host) => (
                  <PlannerHostMenuItem
                    key={host.serverId}
                    host={host}
                    selected={host.serverId === coordinator.serverId}
                    onSelect={coordinator.onHostChange}
                  />
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </View>
          <View style={styles.row}>
            <View style={styles.rowLabel}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {t(`${COPY}.mainModelLabel`)}
              </Text>
              <Text style={styles.hint} testID="cross-host-main-model">
                {coordinator.model
                  ? formatCrossHostModelRef(coordinator.model)
                  : t(`${COPY}.chooseMainModel`)}
              </Text>
              {coordinator.modelUnavailable ? (
                <Text style={styles.errorText}>{t(`${COPY}.mainModelUnavailable`)}</Text>
              ) : null}
              {coordinator.modelProviders.length === 0 && !coordinator.model ? (
                <Text style={styles.hint}>
                  {t("settings.host.modelOrchestration.crossHost.noProviders", {
                    host: coordinator.displayName,
                  })}
                </Text>
              ) : null}
            </View>
            <View style={styles.controlSlot}>
              <CombinedModelSelector
                providers={coordinator.modelProviders}
                selectedProvider={coordinator.model?.provider ?? ""}
                selectedModel={coordinator.model?.model ?? ""}
                onSelect={coordinator.onModelChange}
                isLoading={false}
                disabled={!coordinator.canChoose || coordinator.modelProviders.length === 0}
                serverId={coordinator.serverId}
                desktopPlacement="bottom-start"
              />
            </View>
          </View>
          {coordinator.showWorkspaceRow ? (
            <CrossHostWorkspaceRow
              serverId={coordinator.serverId}
              title={t(`${COPY}.planningWorkspace`, { host: coordinator.displayName })}
              accessibilityLabel={t(`${COPY}.planningWorkspace`, {
                host: coordinator.displayName,
              })}
              workspaces={coordinator.workspaces}
              selectedId={coordinator.selectedWorkspaceId}
              onSelect={coordinator.onSelectWorkspace}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/**
 * The computers that do the work: one row each, with its models and workspace
 * nested beneath it while it is turned on.
 */
function CrossHostComputersGroup({
  hasComputers,
  primaryServerId,
  visibleTargetIds,
  selectableServerIds,
  targets,
  disabled,
  onTargetsChange,
  coordinatorServerId,
  renderTargetExtras,
  workerCount,
  isOverWorkerLimit,
}: {
  hasComputers: boolean;
  primaryServerId: string;
  visibleTargetIds: readonly string[];
  selectableServerIds: readonly string[];
  targets: readonly CrossHostTarget[];
  disabled: boolean;
  onTargetsChange: (targets: CrossHostTarget[]) => void;
  coordinatorServerId: string | null;
  renderTargetExtras: (serverId: string) => ReactNode;
  workerCount: number;
  isOverWorkerLimit: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.group}>
      <View style={styles.groupHeader}>
        <Text style={settingsStyles.sectionHeaderTitle}>{t(`${COPY}.computersGroupTitle`)}</Text>
        <Text style={styles.hint}>{t(`${COPY}.computersGroupHint`)}</Text>
      </View>
      {hasComputers && targets.length === 0 ? (
        <Text style={styles.hint} testID="cross-host-no-targets">
          {t(`${COPY}.noTargets`)}
        </Text>
      ) : null}
      <CrossHostTargetsEditor
        eligibleServerIds={visibleTargetIds}
        selectableServerIds={selectableServerIds}
        primaryServerId={primaryServerId}
        disabled={disabled}
        targetsOverride={targets}
        onTargetsChange={onTargetsChange}
        coordinatorServerId={coordinatorServerId}
        renderTargetExtras={renderTargetExtras}
      />
      <Text style={styles.hint} testID="cross-host-worker-count">
        {t(`${COPY}.workerCount`, {
          count: workerCount,
          computers: targets.length,
          limit: MAX_CROSS_HOST_WORKERS,
        })}
      </Text>
      {isOverWorkerLimit ? (
        <Text style={styles.errorText} testID="cross-host-worker-limit">
          {t(`${COPY}.workerLimit`)}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * One computer's workspace picker. The host name travels in the accessibility
 * label because a nested row's own title is short and the row belongs to a
 * computer named above it.
 */
function CrossHostWorkspaceRow({
  serverId,
  title,
  accessibilityLabel,
  workspaces,
  selectedId,
  onSelect,
  indented = false,
}: {
  serverId: string;
  title: string;
  accessibilityLabel: string;
  workspaces: readonly WorkspaceOption[];
  selectedId: string | null;
  onSelect: (serverId: string, workspaceId: string) => void;
  indented?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const selected = workspaces.find((workspace) => workspace.id === selectedId) ?? null;
  const triggerLabel = selected ? selected.name : t(`${COPY}.chooseWorkspace`);
  // The row is already titled "Workspace", so its second line carries the missing
  // case or the project and branch the work would run against.
  const context = [selected?.project, selected?.branch].filter(Boolean).join(" · ");
  const contextLine =
    workspaces.length === 0 ? <Text style={styles.hint}>{t(`${COPY}.noWorkspace`)}</Text> : null;

  return (
    // A nested row's title is one word, so it keeps the label-left/value-right
    // rhythm of the model row above it. The coordinator row names the computer
    // in its title, which is long enough to squeeze the value column, so it
    // stacks the way the long-value rows in Settings do.
    <View style={[styles.row, indented ? styles.rowIndented : styles.rowStacked]}>
      <View style={indented ? styles.rowLabel : styles.rowLabelStacked}>
        <Text style={styles.rowTitle} numberOfLines={indented ? 1 : 2}>
          {title}
        </Text>
        {contextLine}
        {workspaces.length > 0 && context ? (
          <Text style={styles.hint} numberOfLines={1}>
            {context}
          </Text>
        ) : null}
      </View>
      {workspaces.length > 0 ? (
        <DropdownMenu>
          <View style={indented ? styles.controlSlot : styles.controlSlotStacked}>
            <DropdownTrigger
              accessibilityRole="button"
              accessibilityLabel={accessibilityLabel}
              testID={`cross-host-workspace-trigger-${serverId}`}
            >
              {triggerLabel}
            </DropdownTrigger>
          </View>
          <DropdownMenuContent side="bottom" align="end" width={260}>
            {workspaces.map((workspace) => (
              <CrossHostWorkspaceMenuItem
                key={workspace.id}
                serverId={serverId}
                workspaceId={workspace.id}
                label={workspace.name}
                selected={workspace.id === selectedId}
                onSelect={onSelect}
              />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </View>
  );
}

function PlannerHostMenuItem({
  host,
  selected,
  onSelect,
}: {
  host: PlannerHostOption;
  selected: boolean;
  onSelect: (serverId: string) => void;
}): ReactElement {
  const handleSelect = useCallback(() => onSelect(host.serverId), [host.serverId, onSelect]);
  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect}>
      {host.displayName}
    </DropdownMenuItem>
  );
}

function CrossHostWorkspaceMenuItem({
  serverId,
  workspaceId,
  label,
  selected,
  onSelect,
}: {
  serverId: string;
  workspaceId: string;
  label: string;
  selected: boolean;
  onSelect: (serverId: string, workspaceId: string) => void;
}): ReactElement {
  const handleSelect = useCallback(
    () => onSelect(serverId, workspaceId),
    [onSelect, serverId, workspaceId],
  );
  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect}>
      {label}
    </DropdownMenuItem>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: {
    gap: theme.spacing[4],
  },
  errorText: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  group: {
    gap: theme.spacing[2],
  },
  groupHeader: {
    gap: theme.spacing[1],
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  // Nested rows start on the computer name's rail: past that row's switch.
  rowIndented: {
    paddingLeft: CROSS_HOST_NESTED_ROW_INSET,
  },
  // The label takes the free space; a long computer, model or workspace name
  // truncates in the control beside it (see `controlSlot`) rather than
  // squeezing the label into a one-character column.
  rowLabel: {
    flex: 1,
    marginRight: theme.spacing[3],
    gap: theme.spacing[1],
  },
  // `minWidth: 0` plus a shrink is what lets the one-line name inside the
  // trigger ellipsize: a flex item's automatic minimum size is otherwise its
  // min-content width, so a long name pushes the row wider than the sheet.
  controlSlot: {
    flexShrink: 1,
    minWidth: 0,
  },
  rowStacked: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: theme.spacing[2],
  },
  // `flex`/`flex: 0` set flexBasis 0, which collapses the content's height in a
  // column and lets the field overlap the text. Keep an auto basis.
  rowLabelStacked: {
    flexGrow: 0,
    flexShrink: 0,
    gap: theme.spacing[1],
  },
  controlSlotStacked: {
    flexGrow: 0,
    flexShrink: 0,
    alignSelf: "stretch",
  },
  // A flex item's automatic minimum size is its min-content width, so without
  // this a one-line name stays full width and pushes the row wider than the
  // sheet instead of truncating.
  triggerTextShrink: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  // The two split options are wider than a phone row, so the label has to be
  // allowed onto its own line instead of being squeezed to "How t…".
  splitRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  splitLabel: {
    flexShrink: 0,
  },
  // A bare multiline input has no edge of its own, so the field would read as
  // plain text. The same bordered surface Settings uses for a textarea.
  taskSurface: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  taskInput: {
    minHeight: 72,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    textAlignVertical: "top",
  },
  taskPlaceholder: {
    color: theme.colors.foregroundMuted,
  },
  triggerText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
}));
