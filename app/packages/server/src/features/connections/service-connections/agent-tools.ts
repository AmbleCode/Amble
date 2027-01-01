import { resolve } from "node:path";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";
import { CONNECTIONS_PLAN_REQUIRED } from "../plan/index.js";
import { ServiceConnectionError } from "./errors.js";
import { createServiceConnectionsService, type ReadConnectionInput } from "./service.js";
import type { ServiceConnectionToolAccess, ServiceConnectionToolPort } from "./tools.js";

interface AgentIdentity {
  cwd: string;
  workspaceId?: string;
  provider: string;
  internal?: boolean;
  owner?: AgentOwner;
  restartRecovery?: { principalId?: string };
  session?: unknown;
}
interface Placement<T> {
  record: T;
  assertCurrent(): void;
}
export interface ServiceConnectionAgentDependencies {
  paseoHome: string;
  getAgent(id: string): AgentIdentity | null | undefined;
  /** The running turn, only while it is one this computer's owner started. */
  getLocalOwnerTurn(id: string): object | null;
  isRemoteProvider(provider: string): boolean;
  requirePrincipal(id: string): { permissions: readonly string[]; developer?: unknown };
  /** The owner's per-device "Use my connected accounts" choice. */
  allowsConnectedAccounts?(principalId: string): boolean;
  captureWorkspace(id: string): Promise<Placement<{
    cwd: string;
    projectId: string | null;
    archivedAt?: string | null;
  }> | null>;
  captureProject(id: string): Promise<Placement<{ archivedAt?: string | null }> | null>;
  /** Whether the host's plan includes Connections. */
  connectionsIncluded?: () => boolean;
  /** True when a connector/service has been switched off for this specific agent. */
  isConnectorDisabledForAgent?: (agentId: string, connectorId: string) => boolean;
  /** "Amble permissions" off: per-agent connector switches do not apply. */
  amblePermissionsOff?: (agentId: string) => Promise<boolean>;
}

function deny(): never {
  throw new ServiceConnectionError("CONNECTIONS_ACCESS_DENIED");
}
function identity(agent: AgentIdentity) {
  return JSON.stringify([
    agent.cwd,
    agent.workspaceId,
    agent.provider,
    agent.internal,
    agent.owner,
    agent.restartRecovery?.principalId,
  ]);
}

/** The check behind one call, or null when nobody with access is behind it. */
function principalCheck(
  deps: ServiceConnectionAgentDependencies,
  agentId: string,
  agent: AgentIdentity,
): (() => void) | null {
  const principalId =
    agent.owner?.kind === "device" ? agent.owner.principalId : agent.restartRecovery?.principalId;
  if (principalId)
    return () => {
      // This is the host-stamped local origin, never an unbound catalog default.
      if (!agent.owner && principalId === "local-owner") return;
      const principal = deps.requirePrincipal(principalId);
      const choice = deps.allowsConnectedAccounts?.(principalId);
      // A device the owner gave the accounts to needs no computer-management access for them.
      const required = choice
        ? ["workspace.read", "workspace.write"]
        : ["daemon.manage", "workspace.read", "workspace.write", "hub.execute"];
      if (
        choice === false ||
        principal.developer ||
        !required.every((permission) => principal.permissions.includes(permission))
      )
        deny();
    };
  if (agent.owner) return null;
  // The owner's own chats have no saved owner or principal; only the running turn says so.
  const turn = deps.getLocalOwnerTurn(agentId);
  if (!turn) return null;
  return () => {
    if (deps.getLocalOwnerTurn(agentId) !== turn) deny();
  };
}

/** Read-only tool port. A bound agent never borrows the receiving client's authority. */
export function createServiceConnectionToolPort(
  deps: ServiceConnectionAgentDependencies,
): ServiceConnectionToolPort {
  const assertPlan = () => {
    if (deps.connectionsIncluded?.() === false) throw new Error(CONNECTIONS_PLAN_REQUIRED);
  };
  return {
    async resolveAccess(agentId): Promise<ServiceConnectionToolAccess | null> {
      assertPlan();
      try {
        const initial = deps.getAgent(agentId);
        if (
          !initial?.workspaceId ||
          initial.internal ||
          initial.owner?.kind === "daemon" ||
          deps.isRemoteProvider(initial.provider)
        )
          return null;
        const initialIdentity = identity(initial);
        const session = initial.session;
        const assertPrincipal = principalCheck(deps, agentId, initial);
        if (!assertPrincipal) return null;
        assertPrincipal();
        const workspace = await deps.captureWorkspace(initial.workspaceId);
        if (
          !workspace ||
          workspace.record.archivedAt ||
          resolve(workspace.record.cwd) !== resolve(initial.cwd)
        )
          return null;
        // A projectless workspace has no project that could be archived.
        const projectId = workspace.record.projectId;
        const project = projectId ? await deps.captureProject(projectId) : null;
        if (projectId && (!project || project.record.archivedAt)) return null;
        const assertCurrent = () => {
          assertPlan();
          try {
            const current = deps.getAgent(agentId);
            if (
              !current ||
              current.session !== session ||
              identity(current) !== initialIdentity ||
              deps.isRemoteProvider(current.provider)
            )
              deny();
            workspace.assertCurrent();
            project?.assertCurrent();
            assertPrincipal();
          } catch {
            deny();
          }
        };
        assertCurrent();
        const service = createServiceConnectionsService({
          paseoHome: deps.paseoHome,
          isAuthorized: () => {
            try {
              assertCurrent();
              return true;
            } catch {
              return false;
            }
          },
        });
        const switchedOff =
          (await deps.amblePermissionsOff?.(agentId)) === true
            ? undefined
            : deps.isConnectorDisabledForAgent;
        // Read-only list and content reads escape this adapter. No OAuth flow,
        // mutation, send or provider write is exposed.
        return {
          service: {
            list: () => {
              assertCurrent();
              const isDisabled = switchedOff;
              const items = service.list();
              return isDisabled
                ? items.filter((item) => !isDisabled(agentId, item.providerId))
                : items;
            },
            read: (input: ReadConnectionInput) => {
              assertCurrent();
              if (switchedOff?.(agentId, input.providerId)) deny();
              return service.read(input);
            },
          },
          assertCurrent,
        };
      } catch {
        return null;
      }
    },
  };
}
