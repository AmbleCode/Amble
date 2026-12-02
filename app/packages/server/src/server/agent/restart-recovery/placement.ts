import { realpathSync, statSync } from "node:fs";
import {
  areEquivalentPaths,
  isPathInsideRoot,
  normalizePathForIdentity,
} from "../../../utils/path.js";
import { assertAbsolutePath } from "../../path-utils.js";

export interface RestartRecoveryExecution {
  workspaceId?: string;
  cwd: string;
  config: { cwd: string };
}

export type RestartRecoveryLiveExecution = () => RestartRecoveryExecution | null;

export interface RestartRecoveryPlacement {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly workspaceCwd: string;
  readonly projectRoot: string;
  readonly executionCwd: string;
}

export interface RegisteredRestartPlacement {
  workspaceId: string;
  projectId: string;
  workspaceCwd: string;
  projectRoot: string;
  executionCwd: string;
}

export interface RestartPlacementSnapshot {
  readonly placement: Readonly<RestartRecoveryPlacement>;
  readonly registered: Readonly<RegisteredRestartPlacement>;
}

export function denyRestartPlacement(): never {
  throw new Error("DEVELOPER_ACCESS_DENIED");
}

function canonicalDirectory(value: string): string {
  try {
    assertAbsolutePath(value);
    // Identity helpers permit lexical fallback for discovery. Execution admission
    // first requires an existing directory, so missing paths cannot use it.
    const canonical = realpathSync(value);
    if (!statSync(canonical).isDirectory()) denyRestartPlacement();
    return normalizePathForIdentity(canonical);
  } catch {
    denyRestartPlacement();
  }
}

// One synchronous proof may mention the same literal directory several times.
// Never retain this observation across proof calls or an asynchronous boundary.
type DirectoryProof = (value: string) => string;
function createDirectoryProof(): DirectoryProof {
  const directories = new Map<string, string>();
  return (value) => {
    const observed = directories.get(value);
    if (observed !== undefined) return observed;
    const canonical = canonicalDirectory(value);
    directories.set(value, canonical);
    return canonical;
  };
}

function scopedExecution(
  workspaceCwd: string,
  executionCwd: string,
  directory: DirectoryProof,
): string {
  if (!isPathInsideRoot(workspaceCwd, executionCwd)) denyRestartPlacement();
  const workspace = directory(workspaceCwd);
  const execution = directory(executionCwd);
  if (!isPathInsideRoot(workspace, execution)) denyRestartPlacement();
  return execution;
}

export function captureRestartPlacement(
  registered: RegisteredRestartPlacement,
): RestartPlacementSnapshot {
  return capturePlacement(registered, createDirectoryProof());
}

function capturePlacement(
  registered: RegisteredRestartPlacement,
  directory: DirectoryProof,
): RestartPlacementSnapshot {
  const retained = Object.freeze({ ...registered });
  const placement = Object.freeze({
    workspaceId: retained.workspaceId,
    projectId: retained.projectId,
    workspaceCwd: directory(retained.workspaceCwd),
    projectRoot: directory(retained.projectRoot),
    executionCwd: scopedExecution(retained.workspaceCwd, retained.executionCwd, directory),
  });
  return { placement, registered: retained };
}

export function sameRestartPlacement(
  left: RestartRecoveryPlacement,
  right: RestartRecoveryPlacement,
): boolean {
  return (
    left.workspaceId === right.workspaceId &&
    left.projectId === right.projectId &&
    areEquivalentPaths(left.workspaceCwd, right.workspaceCwd) &&
    areEquivalentPaths(left.projectRoot, right.projectRoot) &&
    areEquivalentPaths(left.executionCwd, right.executionCwd)
  );
}

export function resolveRestartExecution(
  input: RestartRecoveryLiveExecution | undefined,
): RestartRecoveryExecution | null {
  try {
    return input?.() ?? null;
  } catch {
    denyRestartPlacement();
  }
}

/** Repeat strict path checks at dispatch without treating an absent runtime as a grant. */
export function assertRestartExecution(
  snapshot: RestartPlacementSnapshot,
  execution?: RestartRecoveryExecution | null,
): void {
  const directory = createDirectoryProof();
  const current = capturePlacement(snapshot.registered, directory);
  if (!sameRestartPlacement(snapshot.placement, current.placement)) denyRestartPlacement();
  if (!execution) return;
  if (execution.workspaceId !== snapshot.placement.workspaceId) denyRestartPlacement();
  for (const cwd of [execution.cwd, execution.config?.cwd]) {
    if (
      typeof cwd !== "string" ||
      !areEquivalentPaths(
        scopedExecution(snapshot.registered.workspaceCwd, cwd, directory),
        snapshot.placement.executionCwd,
      )
    )
      denyRestartPlacement();
  }
}
