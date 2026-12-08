import { randomUUID } from "node:crypto";
import type { ManagerPeerManagementResult } from "@getpaseo/protocol/manager-peer-management";
import type {
  PromptTaskMode,
  SessionInboundMessage,
  SessionOutboundMessage,
} from "@getpaseo/protocol/messages";
import type { ManagerPeerManagementHost } from "../manager-peer-host/index.js";
import { ManagerError } from "../manager/index.js";
import { isLocalOwnerPrincipalId } from "../../../server/authorization/local-owner.js";
import { prepareManagerPrompt, type ManagerHostControl } from "./control.js";
import { managerSessionPrincipal } from "./session-principal.js";

export interface SessionManagerHostContext {
  managerHost?: ManagerHostControl;
  managerPeerHost?: ManagerPeerManagementHost;
  delivery: { requestSignal: AbortSignal };
  isCleanedUp?: boolean;
  isRemote?: boolean;
  principalId?: string;
  authorization?: {
    allowsPermission(permission: "workspace.write" | "daemon.manage"): boolean;
  };
  agentManager?: {
    getAgent?(agentId: string): { config?: { managerCoordinator?: boolean } } | null | undefined;
    isManagerCoordinator?(agentId: string): boolean;
    hasInFlightRun?(agentId: string): boolean;
  };
  agentStorage?: {
    get?(
      agentId: string,
    ): Promise<{ config?: { managerCoordinator?: boolean } | null } | null | undefined>;
  };
}

export function managerFeatures(
  managerHost: ManagerHostControl | undefined,
  managerPeerHost: ManagerPeerManagementHost | undefined,
) {
  return {
    ...(managerHost ? { manager: { version: 1 as const, ...managerHost.support() } } : {}),
    ...(managerPeerHost ? { managerPeer: { version: 1 as const } } : {}),
  };
}

export function combineTurnGuards(
  ...guards: Array<(() => void) | undefined>
): (() => void) | undefined {
  const active = guards.filter((guard): guard is () => void => Boolean(guard));
  if (active.length === 0) return undefined;
  if (active.length === 1) return active[0];
  return () => {
    for (const guard of active) guard();
  };
}

function sessionManagerPrincipal(host: SessionManagerHostContext) {
  return managerSessionPrincipal({
    principalId: host.principalId,
    isRemote: Boolean(host.isRemote),
    // Developer sessions are retired; every session here is an Owner session.
    isDeveloper: false,
    managesDaemon: host.authorization?.allowsPermission("daemon.manage") ?? false,
  });
}

function assertManagerSessionCurrent(
  host: SessionManagerHostContext,
  principal: ReturnType<typeof managerSessionPrincipal>,
  signal: AbortSignal,
): void {
  if (
    signal.aborted ||
    host.isCleanedUp ||
    !(host.authorization?.allowsPermission("workspace.write") ?? false) ||
    (principal.localOwner && !(host.authorization?.allowsPermission("daemon.manage") ?? false))
  ) {
    throw new ManagerError("MANAGER_ACCESS_DENIED");
  }
}

async function resolveHasManagerRole(
  agentId: string,
  agentManager: SessionManagerHostContext["agentManager"],
  agentStorage: SessionManagerHostContext["agentStorage"],
): Promise<boolean> {
  if (agentManager?.isManagerCoordinator?.(agentId)) return true;
  const liveAgent = agentManager?.getAgent?.(agentId);
  if (liveAgent?.config?.managerCoordinator) return true;
  if (liveAgent) return false;
  const stored = await agentStorage?.get?.(agentId);
  return Boolean(stored?.config?.managerCoordinator);
}

export function dispatchHostManagerMessage(
  host: SessionManagerHostContext,
  msg: SessionInboundMessage,
  emit: (message: SessionOutboundMessage) => void,
): Promise<void> | undefined {
  if (msg.type === "manager.peer.request") return dispatchHostManagerPeerMessage(host, msg, emit);
  if (msg.type !== "manager.request") return undefined;
  const signal = host.delivery.requestSignal;
  const principal = sessionManagerPrincipal(host);
  const assertCurrent = () => assertManagerSessionCurrent(host, principal, signal);
  const result = host.managerHost
    ? host.managerHost.request(msg.input, msg.requestId, {
        ...principal,
        signal,
        assertCurrent,
      })
    : Promise.resolve({
        ok: false as const,
        code: "MANAGER_UNAVAILABLE" as const,
        message: "Manager is unavailable on this computer.",
        uncertain: false,
      });
  return result.then((value) => {
    if (!signal.aborted && !host.isCleanedUp) {
      emit({
        type: "manager.response",
        payload: { requestId: msg.requestId, result: value },
      });
    }
    return undefined;
  });
}

async function dispatchHostManagerPeerMessage(
  host: SessionManagerHostContext,
  msg: Extract<SessionInboundMessage, { type: "manager.peer.request" }>,
  emit: (message: SessionOutboundMessage) => void,
): Promise<void> {
  const signal = host.delivery.requestSignal;
  const assertCurrent = () => {
    if (
      signal.aborted ||
      host.isCleanedUp ||
      !(host.authorization?.allowsPermission("daemon.manage") ?? false)
    ) {
      throw new Error("MANAGER_PEER_ACCESS_DENIED");
    }
  };
  let result: ManagerPeerManagementResult;
  try {
    assertCurrent();
    result = host.managerPeerHost
      ? await host.managerPeerHost.request(msg.input, msg.requestId, {
          ...sessionManagerPrincipal(host),
          signal,
          assertCurrent,
        })
      : { kind: "denied", code: "MANAGER_PEER_UNAVAILABLE" };
    assertCurrent();
  } catch {
    result = { kind: "denied", code: "MANAGER_PEER_ACCESS_DENIED" };
  }
  if (!signal.aborted && !host.isCleanedUp) {
    emit({ type: "manager.peer.response", payload: { requestId: msg.requestId, result } });
  }
}

export async function prepareSessionManagerPrompt(
  host: SessionManagerHostContext,
  input: {
    agentId: string;
    messageId?: string;
    fallbackMessageId?: string;
    taskMode?: PromptTaskMode;
    signal?: AbortSignal;
  },
): Promise<{ assertCurrent(): void; messageId: string } | undefined> {
  const signal = input.signal ?? host.delivery.requestSignal;
  const messageId = input.messageId ?? input.fallbackMessageId ?? randomUUID();
  // A running turn already holds the binding it was admitted with. Steering it must not
  // start a new admission, and a replacement turn is decided by that earlier request.
  if (host.agentManager?.hasInFlightRun?.(input.agentId)) return undefined;
  const hasManagerRole = await resolveHasManagerRole(
    input.agentId,
    host.agentManager,
    host.agentStorage,
  );
  const principal = sessionManagerPrincipal(host);
  const admission = await prepareManagerPrompt(
    host.managerHost,
    {
      agentId: input.agentId,
      messageId,
      taskMode: input.taskMode,
      hasManagerRole,
    },
    {
      ...principal,
      signal,
      assertCurrent: () => assertManagerSessionCurrent(host, principal, signal),
    },
  );
  return admission ? { assertCurrent: admission.assertCurrent, messageId } : undefined;
}

/**
 * Admits a Session prompt and returns the message id and combined turn guard to send it with.
 * `messageId` stays the caller's when no Manager admission is needed.
 */
export async function prepareSessionManagerTurn(
  host: SessionManagerHostContext,
  input: {
    agentId: string;
    messageId?: string;
    fallbackMessageId?: string;
    taskMode?: PromptTaskMode;
    signal?: AbortSignal;
    guards: Array<(() => void) | undefined>;
  },
): Promise<{ messageId?: string; assertCanRun?: () => void }> {
  const admission = await prepareSessionManagerPrompt(host, input);
  return {
    messageId: admission ? admission.messageId : input.messageId,
    assertCanRun: combineTurnGuards(...input.guards, admission?.assertCurrent),
  };
}

export function prepareInitialManagerCreate(
  host: SessionManagerHostContext,
  input: {
    taskMode?: PromptTaskMode;
    clientMessageId?: string;
    requestId?: string;
  },
) {
  if (input.taskMode !== "manager") return { clientMessageId: input.clientMessageId };
  if (!host.managerHost?.support().coordinatorSupported) {
    throw new ManagerError("MANAGER_UNAVAILABLE");
  }
  const signal = host.delivery.requestSignal;
  const principal = sessionManagerPrincipal(host);
  return {
    taskMode: "manager" as const,
    clientMessageId: input.clientMessageId ?? input.requestId ?? randomUUID(),
    prepareInitialTurn: async (agent: { id: string }, messageId: string) => {
      const admission = await prepareManagerPrompt(
        host.managerHost,
        {
          agentId: agent.id,
          messageId,
          taskMode: "manager",
          hasManagerRole: true,
        },
        {
          ...principal,
          signal,
          assertCurrent: () => assertManagerSessionCurrent(host, principal, signal),
        },
      );
      if (!admission) throw new ManagerError("MANAGER_UNAVAILABLE");
      return admission;
    },
  };
}

export async function prepareSharedQueueManagerPrompt(params: {
  agentId: string;
  messageId: string;
  taskMode?: PromptTaskMode;
  managerHost?: ManagerHostControl;
  agentManager?: SessionManagerHostContext["agentManager"];
  agentStorage?: SessionManagerHostContext["agentStorage"];
  notificationSource?: { principalId?: string };
}): Promise<{ assertCurrent(): void; restartPrincipalId?: string } | false | undefined> {
  const hasManagerRole = await resolveHasManagerRole(
    params.agentId,
    params.agentManager,
    params.agentStorage,
  );
  const needsManagerAdmission = params.taskMode === "manager" || hasManagerRole;
  if (!needsManagerAdmission) return undefined;
  const principalId = params.notificationSource?.principalId;
  if (!principalId || !params.managerHost) return false;
  const localOwner = isLocalOwnerPrincipalId(principalId);
  const admission = await prepareManagerPrompt(
    params.managerHost,
    {
      agentId: params.agentId,
      messageId: params.messageId,
      taskMode: params.taskMode,
      hasManagerRole,
    },
    {
      localOwner,
      principalId,
      assertCurrent: () => {},
    },
  );
  if (!admission) return false;
  return {
    assertCurrent: admission.assertCurrent,
    ...(!localOwner ? { restartPrincipalId: principalId } : {}),
  };
}
