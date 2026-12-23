import type { EnvironmentScope } from "@getpaseo/protocol/workspace-environments";
import type { ArtifactsResult } from "@getpaseo/protocol/artifacts";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { WorkspaceBoardLocalTask } from "@getpaseo/protocol/workspace-board";
import type { WorkspaceManagementHost } from "./host.js";
import {
  createWorkspaceBoardSession,
  type WorkspaceBoardAuthority,
} from "../../work-tracking/workspace-board/index.js";
import type { WorkspaceCleanupFeature } from "../workspace-cleanup/index.js";
import type { WorktreeRelationshipsAuthority } from "../worktree-relationships/index.js";

interface WorkspaceScopeChange {
  projectId?: string;
  workspaceId?: string;
  revoked: boolean;
}

function changeTargetsScope(change: WorkspaceScopeChange, value: EnvironmentScope): boolean {
  if (change.workspaceId) return change.workspaceId === value.workspaceId;
  return change.projectId === value.projectId;
}

function changeRevokesScope(change: WorkspaceScopeChange, value: EnvironmentScope): boolean {
  if (change.revoked) return true;
  return Boolean(change.workspaceId && change.projectId && change.projectId !== value.projectId);
}

async function authorizeBoardTaskLinks(
  localTasks: WorkspaceBoardLocalTask[],
  authority: WorkspaceBoardAuthority,
  projectId: string,
) {
  const permitted: WorkspaceBoardLocalTask[] = [];
  for (const task of localTasks) {
    if (!task.workspaceId) {
      permitted.push(task);
      continue;
    }
    try {
      await authority.assertWorkspace(task.workspaceId, projectId);
      permitted.push(task);
    } catch {
      // Keep the project task while concealing a link whose workspace access ended.
      permitted.push({ ...task, workspaceId: null });
    }
  }
  return permitted;
}
function currentBoardTaskLinks(
  localTasks: WorkspaceBoardLocalTask[],
  authority: WorkspaceBoardAuthority,
  projectId: string,
) {
  return localTasks.map((task) => {
    if (!task.workspaceId) return task;
    try {
      authority.assertCurrent?.(projectId, task.workspaceId);
      return task;
    } catch {
      return Object.assign({}, task, { workspaceId: null });
    }
  });
}

export interface WorkspaceManagementAuthority {
  sessionId: string;
  callerId: string;
  /** Current owner/developer and daemon.manage authority; false for app-only viewers. */
  allowed(): boolean;
  allowsProject(projectId: string): boolean;
  projectExists(projectId: string): Promise<boolean>;
  scopeExists(scope: EnvironmentScope): Promise<boolean>;
  /** Invalidate last-moment checks synchronously when host registry records change. */
  subscribeScopes(listener: (change: WorkspaceScopeChange) => void): () => void;
}

/** What an older client is told: dashboards are not there. */
export function withoutDashboards(result: ArtifactsResult): ArtifactsResult {
  if (result.kind === "list")
    return { ...result, artifacts: result.artifacts.filter((entry) => entry.kind !== "dashboard") };
  if ("artifact" in result && result.artifact.kind === "dashboard")
    return {
      kind: "error",
      code: "ARTIFACTS_NOT_FOUND",
      message: "Update Amble to open this dashboard.",
    };
  return result;
}

/** No runtime or workspace manager construction; all effects stay in injected feature owners. */
export function createWorkspaceManagementSession(options: {
  host: WorkspaceManagementHost;
  authority: WorkspaceManagementAuthority;
  boardAuthority?(): WorkspaceBoardAuthority;
  createCleanup?(context: {
    allowed(): boolean;
    assertCurrent(): void;
    signal: AbortSignal;
    authorizeScope(scope: EnvironmentScope): Promise<void>;
    authorizeProject(projectId: string): Promise<void>;
    assertProjectCurrent(projectId: string): void;
    assertScopeCurrent(scope: EnvironmentScope): void;
  }): WorkspaceCleanupFeature;
  emit(message: SessionOutboundMessage): void;
  /** COMPAT(artifactDashboards): false for a client that would reject the kind. */
  supportsDashboards?: () => boolean;
  onDisposalFailure?(): void;
}) {
  const { authority } = options;
  let disposed = false;
  let generation = 0;
  const projectRevisions = new Map<string, number>();
  const workspaceRevisions = new Map<string, number>();
  // Reads may be stale even before an identity has been observed. Keep these
  // epochs separate from revocation so routine metadata updates do not cancel
  // an already admitted recipe or invalidate unrelated active work.
  const projectReadRevisions = new Map<string, number>();
  const workspaceReadRevisions = new Map<string, number>();
  let lifetime = new AbortController();
  let environmentSession:
    | ReturnType<WorkspaceManagementHost["environments"]["createSession"]>
    | undefined;
  let cleanup: WorkspaceCleanupFeature | undefined;
  const scopes = new Map<string, EnvironmentScope>();
  const knownScopes = new Map<string, EnvironmentScope>();
  const projects = new Map<string, number>();
  const key = (scope: EnvironmentScope) => JSON.stringify([scope.projectId, scope.workspaceId]);
  const revision = (scope: EnvironmentScope) =>
    `${projectRevisions.get(scope.projectId) ?? 0}:${workspaceRevisions.get(scope.workspaceId) ?? 0}`;
  const readRevision = (scope: EnvironmentScope) =>
    `${projectReadRevisions.get(scope.projectId) ?? 0}:${workspaceReadRevisions.get(scope.workspaceId) ?? 0}`;
  const allowed = () => !disposed && !lifetime.signal.aborted && authority.allowed();
  const deny = () => {
    throw new Error("WORKSPACE_MANAGEMENT_DENIED");
  };
  const assertAllowed = () => {
    if (!allowed()) deny();
  };
  async function project(projectId: string) {
    const before = projectRevisions.get(projectId) ?? 0;
    const readBefore = projectReadRevisions.get(projectId) ?? 0;
    assertAllowed();
    if (!authority.allowsProject(projectId) || !(await authority.projectExists(projectId))) deny();
    assertAllowed();
    if (!authority.allowsProject(projectId)) deny();
    if (before !== (projectRevisions.get(projectId) ?? 0)) deny();
    if (readBefore !== (projectReadRevisions.get(projectId) ?? 0)) deny();
    projects.set(projectId, before);
  }
  async function authorizeScope(scope: EnvironmentScope) {
    const before = revision(scope);
    const readBefore = readRevision(scope);
    await project(scope.projectId);
    if (!(await authority.scopeExists(scope))) deny();
    assertAllowed();
    if (!authority.allowsProject(scope.projectId)) deny();
    if (before !== revision(scope)) deny();
    if (readBefore !== readRevision(scope)) deny();
    scopes.set(key(scope), { ...scope });
    knownScopes.set(key(scope), { ...scope });
  }
  const currentScope = (scope: EnvironmentScope) =>
    allowed() && authority.allowsProject(scope.projectId) && scopes.has(key(scope));
  const currentWorkspaceAuthority = (): WorkspaceBoardAuthority => ({
    callerId: authority.callerId,
    assertDeveloper: assertAllowed,
    assertProject: project,
    assertWorkspace: (workspaceId, projectId) => authorizeScope({ projectId, workspaceId }),
    signal: lifetime.signal,
  });
  const board = createWorkspaceBoardSession(options.host.board, () => ({
    ...(options.boardAuthority?.() ?? currentWorkspaceAuthority()),
    signal: lifetime.signal,
  }));
  const unsubscribe = authority.subscribeScopes((change) => {
    if (change.projectId && !change.workspaceId)
      projectReadRevisions.set(
        change.projectId,
        (projectReadRevisions.get(change.projectId) ?? 0) + 1,
      );
    if (change.workspaceId)
      workspaceReadRevisions.set(
        change.workspaceId,
        (workspaceReadRevisions.get(change.workspaceId) ?? 0) + 1,
      );
    // Routine metadata refreshes do not revoke an admitted active identity.
    if (!change.revoked && !change.workspaceId) return;
    if (change.projectId && !change.workspaceId) {
      projectRevisions.set(change.projectId, (projectRevisions.get(change.projectId) ?? 0) + 1);
      projects.delete(change.projectId);
    }
    const moved =
      change.workspaceId &&
      [...knownScopes.values()].some(
        (scope) =>
          scope.workspaceId === change.workspaceId &&
          change.projectId &&
          change.projectId !== scope.projectId,
      );
    if (!change.revoked && !moved) return;
    if (change.workspaceId)
      workspaceRevisions.set(
        change.workspaceId,
        (workspaceRevisions.get(change.workspaceId) ?? 0) + 1,
      );
    for (const [id, scope] of knownScopes) {
      if (!changeTargetsScope(change, scope)) continue;
      scopes.delete(id);
      if (changeRevokesScope(change, scope)) {
        knownScopes.delete(id);
        void options.host.environments.service
          .disposeScope(authority.sessionId, scope)
          .catch(() => options.onDisposalFailure?.());
      }
    }
  });
  function environments() {
    return (environmentSession ??= options.host.environments.createSession({
      sessionId: authority.sessionId,
      authorized: allowed,
      authorizeScope: async (value) => {
        try {
          await authorizeScope(value);
          return true;
        } catch {
          return false;
        }
      },
      authorizedNow: currentScope,
      emit: (response) => {
        if (allowed()) options.emit(response);
      },
    }));
  }
  return {
    assertProjectCurrent(projectId: string) {
      assertAllowed();
      if (
        !authority.allowsProject(projectId) ||
        !projects.has(projectId) ||
        projects.get(projectId) !== (projectRevisions.get(projectId) ?? 0)
      )
        deny();
    },
    dispatch(message: SessionInboundMessage): Promise<void> | undefined {
      const requestGeneration = generation;
      if (
        message.type === "workspace.cleanup.scan.request" ||
        message.type === "workspace.cleanup.remove.request" ||
        message.type === "workspace.cleanup.cancel.request"
      ) {
        if (!options.createCleanup) return undefined;
        const feature = (cleanup ??= options.createCleanup({
          allowed,
          assertCurrent: assertAllowed,
          signal: lifetime.signal,
          authorizeScope,
          authorizeProject: project,
          assertProjectCurrent: (id) => {
            assertAllowed();
            if (!projects.has(id) || projects.get(id) !== (projectRevisions.get(id) ?? 0)) deny();
          },
          assertScopeCurrent: (value) => {
            if (!currentScope(value)) deny();
          },
        }));
        if (message.type === "workspace.cleanup.scan.request")
          return feature.session.handleScanRequest(message);
        if (message.type === "workspace.cleanup.remove.request")
          return feature.session.handleRemoveRequest(message);
        return feature.session.handleCancelRequest(message);
      }
      if (message.type === "artifacts.request") {
        const artifactsService = options.host.artifacts;
        if (!artifactsService) return undefined;
        const { requestId } = message;
        // Pass the raw wire object: the service asserts developer access before parsing it.
        return artifactsService
          .handle(
            { requestId, action: message.action },
            {
              assertDeveloper: assertAllowed,
              assertCurrent: assertAllowed,
              signal: lifetime.signal,
            },
          )
          .then((raw) => {
            if (disposed || lifetime.signal.aborted || requestGeneration !== generation)
              return undefined;
            const result = options.supportsDashboards?.() ? raw : withoutDashboards(raw);
            // Outgoing recheck: data never leaves after authority is lost. A bare error carries none.
            if (result.kind !== "error" && !allowed()) return undefined;
            options.emit({ type: "artifacts.response", payload: { requestId, result } });
            return undefined;
          });
      }
      if (message.type === "worktree_relationships_request") {
        const relationships = options.host.relationships;
        if (!relationships) return undefined;
        const requestAuthority: WorktreeRelationshipsAuthority = {
          ...currentWorkspaceAuthority(),
          signal: lifetime.signal,
        };
        return relationships.handle(message, requestAuthority).then(async (result) => {
          if (disposed || lifetime.signal.aborted || requestGeneration !== generation)
            return undefined;
          // A bare error carries no project data and must reach the caller so a denial
          // is visible. Anything with a snapshot requires current authority.
          if (result.kind === "error" && result.snapshot === undefined) {
            options.emit({ type: "worktree_relationships_response", payload: result });
            return undefined;
          }
          const outgoing: WorktreeRelationshipsAuthority = {
            ...(options.boardAuthority?.() ?? currentWorkspaceAuthority()),
            signal: lifetime.signal,
          };
          try {
            await outgoing.assertDeveloper();
            await outgoing.assertProject(message.action.projectId);
            const workspaceId =
              "workspaceId" in message.action && typeof message.action.workspaceId === "string"
                ? message.action.workspaceId
                : undefined;
            if (workspaceId) {
              await outgoing.assertWorkspace(workspaceId, message.action.projectId);
            }
            outgoing.assertCurrent?.(message.action.projectId, workspaceId);
          } catch {
            return undefined;
          }
          if (!allowed()) return undefined;
          options.emit({ type: "worktree_relationships_response", payload: result });
          return undefined;
        });
      }
      if (message.type === "workspace_board_request")
        return board(message).then(async (response) => {
          try {
            const outgoing: WorkspaceBoardAuthority =
              options.boardAuthority?.() ?? currentWorkspaceAuthority();
            await outgoing.assertDeveloper();
            await outgoing.assertProject(message.action.projectId);
            const workspaceId =
              "workspaceId" in message.action && typeof message.action.workspaceId === "string"
                ? message.action.workspaceId
                : undefined;
            if (workspaceId) await outgoing.assertWorkspace(workspaceId, message.action.projectId);
            const result = response.payload.result;
            if ("snapshot" in result && result.snapshot) {
              const cards: typeof result.snapshot.cards = [];
              for (const card of result.snapshot.cards) {
                try {
                  await outgoing.assertWorkspace(card.workspaceId, message.action.projectId);
                  cards.push(card);
                } catch {
                  /* A card removed during delivery is not current project data. */
                }
              }
              if (result.snapshot.localTasks) {
                const localTasks = await authorizeBoardTaskLinks(
                  result.snapshot.localTasks,
                  outgoing,
                  message.action.projectId,
                );
                result.snapshot.localTasks = currentBoardTaskLinks(
                  localTasks,
                  outgoing,
                  message.action.projectId,
                );
              }
              // Link resolution above may await; fence workspace cards after its last read too.
              result.snapshot.cards = cards.filter((card) => {
                try {
                  outgoing.assertCurrent?.(message.action.projectId, card.workspaceId);
                  return true;
                } catch {
                  return false;
                }
              });
            }
            outgoing.assertCurrent?.(message.action.projectId, workspaceId);
          } catch {
            return undefined;
          }
          if (!disposed && !lifetime.signal.aborted && requestGeneration === generation)
            options.emit(response);
          return undefined;
        });
      if (message.type === "workspace.environments.request") return environments().handle(message);
      return undefined;
    },
    /** Permission changes retire old in-flight work. A later request gets a fresh boundary. */
    async revoke() {
      generation++;
      lifetime.abort();
      scopes.clear();
      knownScopes.clear();
      projects.clear();
      const retired = environmentSession;
      environmentSession = undefined;
      cleanup?.session.dispose();
      cleanup = undefined;
      await retired?.dispose();
      if (!disposed) lifetime = new AbortController();
    },
    async dispose() {
      generation++;
      disposed = true;
      lifetime.abort();
      scopes.clear();
      knownScopes.clear();
      projects.clear();
      unsubscribe();
      cleanup?.session.dispose();
      await environmentSession?.dispose();
    },
  };
}
