import { createHash } from "node:crypto";
import type { BotAgentBinding } from "@getpaseo/protocol/bot-pages";
import type { BotResponsibilityTarget } from "@getpaseo/protocol/bot-responsibilities";
import type { AgentManager } from "../../../../server/agent/agent-manager.js";
import type { AgentStorage, StoredAgentRecord } from "../../../../server/agent/agent-storage.js";
import type {
  PersistedProjectRecord,
  PersistedWorkspaceRecord,
  ProjectRegistry,
  WorkspaceRegistry,
} from "../../../../server/workspace-registry.js";
import {
  authorizeRestartRecovery,
  createRestartRecoveryInitialization,
  type RestartRecoveryAuthority,
} from "../../../../server/agent/restart-recovery/index.js";
import type { BotsPagesService } from "../pages/index.js";
import {
  BotsResponsibilityError,
  type BotsResponsibilityAccess,
  type BotsResponsibilityPorts,
} from "../responsibilities/index.js";

/** Proof that a registry placement is unchanged; absent from a registry that cannot prove it. */
export interface RegistryPlacementGuard<TRecord> {
  readonly record: Readonly<TRecord>;
  assertCurrent(): void;
}
interface PlacementCapture<TRecord> {
  get(id: string): Promise<TRecord | null>;
  capturePlacement?(id: string): Promise<RegistryPlacementGuard<TRecord>>;
}

export interface ResponsibilityAuthorityPorts {
  serverId: string;
  storage: Pick<AgentStorage, "get">;
  manager: Pick<AgentManager, "getAgent">;
  authority: RestartRecoveryAuthority & {
    workspaces: Pick<WorkspaceRegistry, "get"> &
      Pick<PlacementCapture<PersistedWorkspaceRecord>, "capturePlacement">;
    projects: Pick<ProjectRegistry, "get"> &
      Pick<PlacementCapture<PersistedProjectRecord>, "capturePlacement">;
  };
  pages: Pick<BotsPagesService, "execute">;
  assertOpen(): void;
  generation(agentId: string): number;
}
const denied = () => {
  throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
};
// Responsibilities are granted on a project, so a projectless workspace has none.
function grantedProject(projectId: string | null): string {
  return projectId ?? denied();
}
function rethrowAuthorizationError(error: unknown): never {
  // These are the existing remote-access/restart admission denial contracts.
  // Unknown dependency failures must not enable the restricted-controls fallback.
  if (
    error instanceof Error &&
    (error.message === "OWNER_CREDENTIAL_DENIED" || error.message === "DEVELOPER_ACCESS_DENIED")
  )
    denied();
  throw error;
}
function authorization<T>(operation: () => T): T {
  try {
    return operation();
  } catch (error) {
    rethrowAuthorizationError(error);
  }
}
async function asynchronousAuthorization<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    rethrowAuthorizationError(error);
  }
}
const identity = (record: StoredAgentRecord) =>
  JSON.stringify([
    record.id,
    record.provider,
    record.config?.model ?? null,
    record.cwd,
    record.workspaceId,
    record.owner ?? null,
    record.restartRecovery?.principalId ??
      (record.owner?.kind === "device" ? record.owner.principalId : null),
    record.restartRecovery?.requiresLiveSession === true,
    record.crossHostLocalWorker === true,
    record.config?.remoteInference === true,
    !!record.archivedAt,
  ]);
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** Original device authority is independent of the session that reviews a responsibility. */
export function createResponsibilityAuthority(ports: ResponsibilityAuthorityPorts) {
  function assertOriginal(record: StoredAgentRecord) {
    ports.assertOpen();
    if (
      record.archivedAt ||
      record.internal ||
      !record.workspaceId ||
      record.owner?.kind === "daemon" ||
      record.crossHostLocalWorker ||
      record.config?.remoteInference ||
      record.restartRecovery?.requiresLiveSession ||
      ports.authority.isRemoteProvider(record.provider)
    )
      denied();
    const principalId =
      record.restartRecovery?.principalId ??
      (record.owner?.kind === "device" ? record.owner.principalId : undefined);
    if (principalId) {
      const principal = authorization(() => ports.authority.principal(principalId));
      if (
        principal.developer ||
        !["daemon.manage", "automation.manage", "workspace.write"].every((permission) =>
          principal.permissions.includes(permission),
        )
      )
        denied();
    }
    return principalId ?? "local-owner";
  }
  async function binding(
    access: BotsResponsibilityAccess,
    agentId: string,
  ): Promise<BotAgentBinding | null> {
    const check = () => {
      ports.assertOpen();
      access.assertCurrent();
    };
    check();
    if (!(await access.authorize())) denied();
    check();
    const result = await ports.pages
      .execute(
        {
          ownerId: access.ownerId,
          actor: "owner",
          // Full self-tool authorization can itself read Pages. Keep it outside
          // that owner's lane; this internal lookup retains its sync caller fence.
          authorize: async () => {
            check();
            return true;
          },
          authorizeAgent: async (id) => {
            check();
            return id === agentId;
          },
        },
        { action: "list_bindings" },
      )
      .catch((error: unknown) => {
        // Pages may wrap a caller-fence failure. Recover only the current
        // caller denial outside its lane; otherwise preserve the Pages error.
        check();
        throw error;
      });
    check();
    if (!(await access.authorize())) denied();
    check();
    return result.type === "bindings"
      ? (result.bindings.find((row) => row.agentId === agentId) ?? null)
      : null;
  }
  const resolve: BotsResponsibilityPorts["resolveAuthority"] = async (access, target) => {
    if (
      access.ownerId !== "owner" ||
      target.serverId !== ports.serverId ||
      !(await access.authorize())
    )
      denied();
    access.assertCurrent();
    const value = await ports.storage.get(target.agentId);
    if (!value || value.id !== target.agentId || value.workspaceId !== target.workspaceId) denied();
    const record = structuredClone(value!);
    const principalId = assertOriginal(record);
    const stamp = identity(record),
      generation = ports.generation(record.id);
    const { workspaces, projects } = ports.authority;
    if (
      typeof workspaces.capturePlacement !== "function" ||
      typeof projects.capturePlacement !== "function"
    )
      denied();
    const workspace = await asynchronousAuthorization(() =>
      workspaces.capturePlacement!(record.workspaceId!),
    );
    authorization(() => workspace.assertCurrent());
    if (workspace.record.workspaceId !== record.workspaceId || workspace.record.archivedAt)
      denied();
    const projectId = grantedProject(workspace.record.projectId);
    const project = await asynchronousAuthorization(() => projects.capturePlacement!(projectId));
    const checkPlacement = () => {
      authorization(() => workspace.assertCurrent());
      authorization(() => project.assertCurrent());
    };
    checkPlacement();
    if (project.record.projectId !== workspace.record.projectId || project.record.archivedAt)
      denied();
    const guard = await asynchronousAuthorization(() =>
      authorizeRestartRecovery(record, ports.authority, () => ports.manager.getAgent(record.id)),
    );
    const page = await binding(access, target.agentId);
    if (!page || page.dotId !== target.dotId) denied();
    const latest = await ports.storage.get(record.id);
    if (!latest || identity(latest) !== stamp) denied();
    const check = () => {
      access.assertCurrent();
      assertOriginal(record);
      checkPlacement();
      authorization(guard);
      if (ports.generation(record.id) !== generation) denied();
      const live = ports.manager.getAgent(record.id);
      if (
        live &&
        (live.id !== record.id ||
          live.provider !== record.provider ||
          live.config.remoteInference ||
          (live as { crossHostLocalWorker?: boolean }).crossHostLocalWorker ||
          (live.config.model ?? null) !== (record.config?.model ?? null) ||
          JSON.stringify(live.owner ?? null) !== JSON.stringify(record.owner ?? null))
      )
        denied();
    };
    check();
    const initialization = createRestartRecoveryInitialization({
      record,
      guard,
      getRecord: (id) => ports.storage.get(id),
      assertCanRun: check,
      assertIntent: (candidate) => {
        if (identity(candidate) !== stamp) denied();
        assertOriginal(candidate);
      },
    });
    const initializationAdmission: typeof initialization = {
      recheck: (context) =>
        asynchronousAuthorization(async () => initialization.recheck?.(context)),
      assertCurrent: (context) => authorization(() => initialization.assertCurrent(context)),
    };
    return {
      snapshot: {
        ownerId: access.ownerId,
        principalId,
        kind: "durable_owner",
        target: { ...target },
        provider: record.provider,
        model: record.config?.model ?? null,
        executionPlacement: digest({ placement: guard.placement, owner: record.owner ?? null }),
        grantRevision: digest(page),
      },
      assertCurrent: check,
      initializationAdmission,
    };
  };
  async function targetForAgent(agentId: string): Promise<BotResponsibilityTarget | null> {
    const record = await ports.storage.get(agentId);
    if (!record || record.id !== agentId || !record.workspaceId) return null;
    assertOriginal(record);
    const access: BotsResponsibilityAccess = {
      ownerId: "owner",
      actor: "agent",
      agentId,
      authorize: async () => {
        ports.assertOpen();
        return true;
      },
      assertCurrent: ports.assertOpen,
    };
    const page = await binding(access, agentId);
    if (!page) return null;
    const target = {
      serverId: ports.serverId,
      agentId,
      workspaceId: record.workspaceId,
      dotId: page.dotId,
    };
    await resolve(access, target);
    return target;
  }
  return { resolve, targetForAgent };
}
