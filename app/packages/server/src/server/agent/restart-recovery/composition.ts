import { isLocalOwnerPrincipalId } from "../../authorization/local-owner.js";
import type { StoredAgentRecord } from "../agent-storage.js";
import type { AgentStreamEvent } from "../agent-sdk-types.js";
import type { AgentInitializationAdmission, AgentInitializationContext } from "../agent-manager.js";
import type { AgentOwner } from "../agent-owner.js";
import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import {
  authorizeRestartRecovery,
  type RestartRecoveryAuthority,
  type RestartRecoveryGuard,
} from "./authorization.js";
import { denyRestartPlacement } from "./placement.js";
import type { RestartRecoveryExecution } from "./placement.js";
import type { RestartRecoveryAdmission, RestartRecoveryDependencies } from "./recovery.js";
import { RESTART_RECOVERY_FAILED } from "./contracts.js";

export function createRestartRecoveryAuthorization(dependencies: {
  authority: RestartRecoveryAuthority;
  getAgent(id: string): RestartRecoveryExecution | null;
}): RestartRecoveryDependencies["authorize"] {
  return (record) =>
    authorizeRestartRecovery(record, dependencies.authority, () =>
      dependencies.getAgent(record.id),
    );
}

function ownerIdentity(owner?: AgentOwner): readonly string[] | null {
  if (!owner) return null;
  return owner.kind === "device"
    ? [owner.kind, owner.principalId]
    : [owner.kind, owner.daemonId, owner.executionId];
}

function initializationIdentity(
  context: Pick<
    AgentInitializationContext,
    "agentId" | "workspaceId" | "owner" | "labels" | "crossHostLocalWorker"
  >,
  config: Pick<AgentInitializationContext["config"], "provider" | "model" | "remoteInference">,
): string {
  return JSON.stringify([
    context.agentId,
    context.workspaceId ?? null,
    ownerIdentity(context.owner),
    getParentAgentIdFromLabels(context.labels),
    context.crossHostLocalWorker === true,
    config.provider,
    config.model ?? null,
    config.remoteInference === true,
  ]);
}

function storedInitializationIdentity(record: StoredAgentRecord): string {
  return initializationIdentity(
    {
      agentId: record.id,
      workspaceId: record.workspaceId,
      owner: record.owner,
      labels: record.labels,
      crossHostLocalWorker: record.crossHostLocalWorker,
    },
    {
      provider: record.provider,
      model: record.config?.model ?? undefined,
      remoteInference: record.config?.remoteInference,
    },
  );
}

/** Carry the ORIGINAL authority to prospective native inputs, without inventing a live agent. */
export function createRestartRecoveryInitialization(dependencies: {
  record: StoredAgentRecord;
  guard: RestartRecoveryGuard;
  getRecord(id: string): Promise<StoredAgentRecord | null>;
  assertCanRun(): void;
  assertIntent(record: StoredAgentRecord): void;
}): AgentInitializationAdmission {
  const agentId = dependencies.record.id;
  const identity = storedInitializationIdentity(dependencies.record);
  const storedCwd = dependencies.record.cwd;
  let reviewed: StoredAgentRecord | null = null;
  const candidate = (context: AgentInitializationContext): RestartRecoveryExecution => ({
    workspaceId: context.workspaceId,
    cwd: context.launchConfig.cwd,
    config: context.config,
  });
  const assertReferences = (context: AgentInitializationContext) => {
    dependencies.assertCanRun();
    if (
      !reviewed ||
      reviewed.cwd !== storedCwd ||
      storedInitializationIdentity(reviewed) !== identity ||
      initializationIdentity(context, context.config) !== identity ||
      initializationIdentity(context, context.launchConfig) !== identity
    )
      denyRestartPlacement();
    dependencies.assertIntent(reviewed);
  };
  const assertCurrent = (context: AgentInitializationContext) => {
    assertReferences(context);
    dependencies.guard.assertInitializationCurrent(candidate(context));
  };
  return Object.freeze({
    async recheck(context: AgentInitializationContext) {
      reviewed = null;
      dependencies.assertCanRun();
      reviewed = await dependencies.getRecord(agentId);
      assertReferences(context);
      // Storage/config/plugin/client awaits cannot refresh the captured authority.
      // The original placement re-read is the final asynchronous boundary here.
      await dependencies.guard.assertInitializationPlacement(candidate(context));
      assertCurrent(context);
    },
    assertCurrent,
  });
}

export interface RestartRecoveryContinuationOptions extends RestartRecoveryAdmission {
  isRestartRecovery: true;
  restartPrincipalId?: string;
  routingEntryBlocked?: boolean | undefined;
}

export interface RestartRecoveryContinuationManager {
  /** Requires the RECEIVING manager's existing asynchronous admission hook. */
  streamAgent(
    id: string,
    prompt: string,
    options: RestartRecoveryContinuationOptions,
  ): AsyncGenerator<AgentStreamEvent>;
}

/** Actual bootstrap adapter: retains both fences across the additional storage await. */
export function createRestartRecoveryContinuation(dependencies: {
  getRecord(id: string): Promise<StoredAgentRecord | null>;
  manager: RestartRecoveryContinuationManager;
  warn(id: string, code: string): void;
}): RestartRecoveryDependencies["continue"] {
  return async (id, prompt, admission) => {
    const record = await dependencies.getRecord(id);
    admission.assertCanRun();
    const principalId = record?.restartRecovery?.principalId;
    const options: RestartRecoveryContinuationOptions = {
      assertCanRun: admission.assertCanRun,
      assertAdmissionCurrent: admission.assertAdmissionCurrent,
      isRestartRecovery: true,
      routingEntryBlocked:
        record?.restartRecovery?.routingEntryBlocked ??
        (principalId && !isLocalOwnerPrincipalId(principalId) ? true : undefined),
      restartPrincipalId:
        record?.restartRecovery?.principalId ??
        (record?.owner?.kind === "device" ? record.owner.principalId : undefined),
    };
    const stream = dependencies.manager.streamAgent(id, prompt, options);
    await stream.next();
    void (async () => {
      try {
        for await (const _event of stream) {
          /* the manager owns events and final delivery */
        }
      } catch {
        dependencies.warn(id, RESTART_RECOVERY_FAILED);
      }
    })();
  };
}
