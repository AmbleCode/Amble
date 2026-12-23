import type { StoredAgentRecord } from "../agent-storage.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../workspace-registry.js";
import {
  assertRestartExecution,
  captureRestartPlacement,
  denyRestartPlacement,
  resolveRestartExecution,
  sameRestartPlacement,
  type RestartPlacementSnapshot,
  type RestartRecoveryExecution,
  type RestartRecoveryLiveExecution,
  type RestartRecoveryPlacement,
} from "./placement.js";

interface RecoveryAdmission {
  permissions: readonly string[];
  developer?: { projectIds: readonly string[] };
}

export interface RestartRecoveryAuthority {
  workspaces: Pick<WorkspaceRegistry, "get">;
  projects: Pick<ProjectRegistry, "get">;
  principal(id: string): RecoveryAdmission;
  allowsModel(provider: string, model?: string): boolean;
  isRemoteProvider(provider: string): boolean;
}

export interface RestartRecoveryGuard {
  (): void;
  readonly placement: Readonly<RestartRecoveryPlacement>;
  /** Re-read placement and require the actual live execution immediately before a prompt. */
  assertExecutionPlacement(): Promise<void>;
  /** Review prospective final native inputs against the ORIGINAL placement, without a live worker. */
  assertInitializationPlacement(candidate: RestartRecoveryExecution): Promise<void>;
  /** Repeat current principal and strict candidate/path checks immediately before native initialization. */
  assertInitializationCurrent(candidate: RestartRecoveryExecution): void;
}

async function currentPlacement(
  record: StoredAgentRecord,
  dependencies: RestartRecoveryAuthority,
): Promise<RestartPlacementSnapshot> {
  if (!record.workspaceId) denyRestartPlacement();
  const workspace = await dependencies.workspaces.get(record.workspaceId);
  if (!workspace || workspace.archivedAt || workspace.workspaceId !== record.workspaceId)
    denyRestartPlacement();
  // Recovery pins a project root, so a workspace without a project is not resumed.
  if (!workspace.projectId) denyRestartPlacement();
  const project = await dependencies.projects.get(workspace.projectId);
  if (!project || project.archivedAt || project.projectId !== workspace.projectId)
    denyRestartPlacement();
  const snapshot = captureRestartPlacement({
    workspaceId: workspace.workspaceId,
    projectId: project.projectId,
    workspaceCwd: workspace.cwd,
    projectRoot: project.rootPath,
    executionCwd: record.cwd,
  });
  // Registry records can be replaced while an asynchronous lookup is pending.
  // The queue's existing generation fence still owns the surrounding lease.
  const latestWorkspace = await dependencies.workspaces.get(record.workspaceId);
  const latestProject = await dependencies.projects.get(project.projectId);
  if (!latestWorkspace || !latestProject || latestWorkspace.archivedAt || latestProject.archivedAt)
    denyRestartPlacement();
  const latest = captureRestartPlacement({
    workspaceId: latestWorkspace.workspaceId,
    projectId: latestProject.projectId,
    workspaceCwd: latestWorkspace.cwd,
    projectRoot: latestProject.rootPath,
    executionCwd: record.cwd,
  });
  if (
    latestWorkspace.projectId !== latestProject.projectId ||
    !sameRestartPlacement(snapshot.placement, latest.placement)
  )
    denyRestartPlacement();
  return snapshot;
}

export async function authorizeRestartRecovery(
  record: StoredAgentRecord,
  dependencies: RestartRecoveryAuthority,
  execution?: RestartRecoveryLiveExecution,
  /** Distinct host-only admissions; an actor projection is not managed-goal permission. */
  options?:
    | { purpose: "managed-goal" }
    | {
        actor: { kind: "local-owner" } | { kind: "principal"; principalId: string };
        assertCurrent(): void;
      },
): Promise<RestartRecoveryGuard> {
  const managedGoal = options && "purpose" in options && options.purpose === "managed-goal";
  const currentActor = options && "actor" in options ? options : undefined;
  if (
    record.crossHostLocalWorker ||
    (!managedGoal &&
      (record.config?.remoteInference ||
        dependencies.isRemoteProvider(record.provider) ||
        record.restartRecovery?.requiresLiveSession))
  )
    throw new Error("DEVELOPER_ACCESS_DENIED");
  const placement = await currentPlacement(record, dependencies);
  currentActor?.assertCurrent();
  let principalId =
    record.restartRecovery?.principalId ??
    (record.owner?.kind === "device" ? record.owner.principalId : undefined);
  if (currentActor)
    principalId =
      currentActor.actor.kind === "principal" ? currentActor.actor.principalId : undefined;
  const assertPrincipal = () => {
    currentActor?.assertCurrent();
    if (!principalId) return;
    const admission = dependencies.principal(principalId);
    if (
      !admission.permissions.some((value) => value === "workspace.write" || value === "hub.execute")
    )
      throw new Error("DEVELOPER_ACCESS_DENIED");
    if (
      admission.developer &&
      (!admission.developer.projectIds.includes(placement.placement.projectId) ||
        !dependencies.allowsModel(record.provider, record.config?.model ?? undefined))
    )
      throw new Error("DEVELOPER_ACCESS_DENIED");
  };
  let observedLive = false;
  const assertCanRun = () => {
    assertPrincipal();
    const live = resolveRestartExecution(execution);
    if (observedLive && !live) denyRestartPlacement();
    assertRestartExecution(placement, live);
    observedLive ||= live !== null;
  };
  const assertInitializationCurrent = (candidate: RestartRecoveryExecution) => {
    // Prospective initialization never substitutes for an observed live worker.
    // assertRestartExecution also accepts absent live state for stored admission;
    // this separate port always requires concrete final native inputs.
    if (!candidate) denyRestartPlacement();
    assertPrincipal();
    assertRestartExecution(placement, candidate);
  };
  assertCanRun();
  return Object.freeze(
    Object.assign(assertCanRun, {
      placement: placement.placement,
      assertInitializationCurrent,
      async assertInitializationPlacement(candidate: RestartRecoveryExecution) {
        const current = await currentPlacement(record, dependencies);
        if (!sameRestartPlacement(placement.placement, current.placement)) denyRestartPlacement();
        assertInitializationCurrent(candidate);
      },
      async assertExecutionPlacement() {
        const current = await currentPlacement(record, dependencies);
        if (!sameRestartPlacement(placement.placement, current.placement)) denyRestartPlacement();
        const live = resolveRestartExecution(execution);
        if (!live) denyRestartPlacement();
        assertPrincipal();
        assertRestartExecution(placement, live);
        observedLive = true;
      },
    }),
  );
}
