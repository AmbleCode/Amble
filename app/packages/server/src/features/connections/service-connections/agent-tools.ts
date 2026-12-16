import { resolve } from "node:path";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";
import { limitsForTier } from "../../account-billing/entitlements/index.js";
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
  isRemoteProvider(provider: string): boolean;
  requirePrincipal(id: string): { permissions: readonly string[]; developer?: unknown };
  /** The owner's per-device "Use my connected accounts" choice. */
  allowsConnectedAccounts?(principalId: string): boolean;
  captureWorkspace(
    id: string,
  ): Promise<Placement<{ cwd: string; projectId: string; archivedAt?: string | null }> | null>;
  captureProject(id: string): Promise<Placement<{ archivedAt?: string | null }> | null>;
  /** Verified host tier. Connections are Pro and above. */
  getHostTier?: () => string | null | undefined;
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

/** Read-only tool port. A bound agent never borrows the receiving client's authority. */
export function createServiceConnectionToolPort(
  deps: ServiceConnectionAgentDependencies,
): ServiceConnectionToolPort {
  return {
    async resolveAccess(agentId): Promise<ServiceConnectionToolAccess | null> {
      try {
        const initial = deps.getAgent(agentId);
        if (
          !initial?.workspaceId ||
          initial.internal ||
          initial.owner?.kind === "daemon" ||
          deps.isRemoteProvider(initial.provider)
        )
          return null;
        // Connections are a Pro-and-above feature. An unverified or absent tier
        // is handled by the caller; a known Free tier is denied.
        const tier = deps.getHostTier?.();
        if (tier && !limitsForTier(tier).connections) return null;
        const initialIdentity = identity(initial);
        const session = initial.session;
        const principalId =
          initial.owner?.kind === "device"
            ? initial.owner.principalId
            : initial.restartRecovery?.principalId;
        if (!principalId) return null;
        const assertPrincipal = () => {
          // This is the host-stamped local origin, never an unbound catalog default.
          if (!initial.owner && principalId === "local-owner") return;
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
        assertPrincipal();
        const workspace = await deps.captureWorkspace(initial.workspaceId);
        if (
          !workspace ||
          workspace.record.archivedAt ||
          resolve(workspace.record.cwd) !== resolve(initial.cwd)
        )
          return null;
        const project = await deps.captureProject(workspace.record.projectId);
        if (!project || project.record.archivedAt) return null;
        const assertCurrent = () => {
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
            project.assertCurrent();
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
        // Read-only list and content reads escape this adapter. No OAuth flow,
        // mutation, send or provider write is exposed.
        return {
          service: {
            list: () => {
              assertCurrent();
              return service.list();
            },
            read: (input: ReadConnectionInput) => {
              assertCurrent();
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
