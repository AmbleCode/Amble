import type { ManagerIdentity, ManagerScope } from "@getpaseo/protocol/manager";
import {
  ManagerError,
  managerDigest,
  type ManagerAuthority,
  type ManagerToolPorts,
} from "../manager/index.js";
import { captureManagerAuthority, type ManagerAuthorityPorts } from "./authority.js";
import type { ManagerRequestContext } from "./control.js";

export interface ManagerCurrentTurn {
  turnId: string;
  nativeId: string;
  principalId?: string;
  messageIds: string[];
}
export interface ManagerTurnPorts {
  authority: ManagerAuthorityPorts;
  resolve(agentId: string, authority: ManagerAuthority): Promise<ManagerIdentity>;
  scope(agentId: string): Promise<ManagerScope>;
  setRole(
    agentId: string,
    enabled: boolean,
    assertCurrent: () => void,
    contextKey?: string,
  ): Promise<void>;
  currentTurn(agentId: string, committed: boolean): Promise<ManagerCurrentTurn | undefined>;
  activeTurnId(agentId: string): string | undefined;
  isCoordinator(agentId: string): boolean;
}
interface Binding {
  manager: ManagerIdentity;
  messageId: string;
  authority: ManagerAuthority;
  turnId?: string;
  nativeId?: string;
}

/** Admission comes from the authenticated user turn; agent IDs and role labels grant nothing. */
export function createManagerTurnBindings(ports: ManagerTurnPorts) {
  const bindings = new Map<string, Binding>();
  const assertBinding = (agentId: string, binding: Binding) => {
    binding.authority.assertCurrent();
    binding.authority.assertScope(binding.manager.scope);
    if (bindings.get(agentId) !== binding || !ports.isCoordinator(agentId))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    if (binding.turnId && ports.activeTurnId(agentId) !== binding.turnId)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
  };
  return {
    async prepare(
      agentId: string,
      messageId: string,
      managerMode: boolean,
      context: ManagerRequestContext,
    ) {
      context.assertCurrent();
      if (ports.activeTurnId(agentId)) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const authority = captureManagerAuthority(ports.authority, {
        requestId: messageId,
        origin: "coordinator",
        principalId: context.principalId,
        localOwner: context.localOwner,
      });
      const scope = await ports.scope(agentId);
      authority.assertScope(scope);
      context.assertCurrent();
      if (!managerMode) {
        if (scope.kind === "host") throw new ManagerError("MANAGER_SCOPE_INVALID");
        await ports.setRole(agentId, false, () => {
          context.assertCurrent();
          authority.assertScope(scope);
        });
        bindings.delete(agentId);
        return {
          assertCurrent: () => {
            context.assertCurrent();
            authority.assertScope(scope);
          },
        };
      }
      const manager = await ports.resolve(agentId, authority);
      context.assertCurrent();
      authority.assertScope(manager.scope);
      const contextKey = managerDigest([
        authority.principalKey,
        authority.durablePrincipal?.authorityKey,
        manager.scope,
        messageId,
      ]);
      await ports.setRole(
        agentId,
        true,
        () => {
          context.assertCurrent();
          authority.assertScope(manager.scope);
        },
        contextKey,
      );
      context.assertCurrent();
      const binding: Binding = { manager, messageId, authority };
      bindings.set(agentId, binding);
      return {
        assertCurrent: () => {
          context.assertCurrent();
          assertBinding(agentId, binding);
        },
      };
    },
    assertCallerCurrent(agentId: string) {
      const binding = bindings.get(agentId);
      if (!binding || !ports.activeTurnId(agentId)) throw new ManagerError("MANAGER_ACCESS_DENIED");
      assertBinding(agentId, binding);
    },
    resolveCaller: (async (agentId: string, requestId: string, signal?: AbortSignal) => {
      const binding = bindings.get(agentId);
      if (!binding) throw new ManagerError("MANAGER_ACCESS_DENIED");
      assertBinding(agentId, binding);
      signal?.throwIfAborted();
      const turn = await ports.currentTurn(agentId, true);
      assertBinding(agentId, binding);
      signal?.throwIfAborted();
      if (
        !turn ||
        !turn.messageIds.includes(binding.messageId) ||
        turn.principalId !== binding.authority.durablePrincipal?.principalId ||
        (binding.turnId && (binding.turnId !== turn.turnId || binding.nativeId !== turn.nativeId))
      )
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      binding.turnId = turn.turnId;
      binding.nativeId = turn.nativeId;
      const authority: ManagerAuthority = {
        ...binding.authority,
        requestId,
        assertCurrent: () => {
          signal?.throwIfAborted();
          assertBinding(agentId, binding);
        },
        recheck: async () => {
          signal?.throwIfAborted();
          assertBinding(agentId, binding);
        },
        ...(signal ? { signal } : {}),
      };
      return { managerId: binding.manager.id, authority };
    }) satisfies ManagerToolPorts["resolveCaller"],
    dispose() {
      bindings.clear();
    },
  };
}
