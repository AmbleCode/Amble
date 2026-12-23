// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Logger } from "pino";
import type { ModeChangeActor } from "../../features/agent-session/agent-mode-guard/index.js";
import type { AgentGoalEdit, AgentGoalModeChange } from "@getpaseo/protocol/agent-goal";
import { withoutHostOnlyLabels } from "./reserved-agent-labels.js";

import {
  AgentRunCancellationError,
  type AgentRunCancellationResult,
  type ManagedAgent,
} from "./agent-manager.js";
import type { StoredAgentRecord } from "./agent-storage.js";
import type { AgentProvider, AgentProviderNotice } from "./agent-sdk-types.js";

export type LifecycleAgentSnapshot = Pick<ManagedAgent, "id" | "cwd" | "lifecycle" | "internal">;

export interface LifecycleAgentManager {
  getAgent(agentId: string): LifecycleAgentSnapshot | null;
  hasInFlightRun(agentId: string): boolean;
  cancelAgentRun(agentId: string): Promise<AgentRunCancellationResult>;
  archiveAgentForClient(
    agentId: string,
    options?: { actorAgentId?: string },
  ): Promise<{ archivedAt: string }>;
  closeAgent(agentId: string): Promise<void>;
  setLabels(agentId: string, labels: Record<string, string>): Promise<void>;
  detachAgent(agentId: string): Promise<{
    record: StoredAgentRecord;
    live: boolean;
    previousParentAgentId: string | null;
  }>;
  notifyAgentState(agentId: string): void;
  setAgentMode(
    agentId: string,
    modeId: string,
    actor: ModeChangeActor,
    options?: { expectedProvider?: AgentProvider },
  ): Promise<AgentProviderNotice | null>;
  setAgentGoalObjective?(
    agentId: string,
    input: AgentGoalEdit,
    assertCanChange: () => Promise<void>,
  ): Promise<void>;
  setAgentGoalMode?(
    agentId: string,
    input: AgentGoalModeChange,
    assertCanChange: () => Promise<void>,
  ): Promise<void>;
  updateAgentMetadata(
    agentId: string,
    updates: {
      title?: string;
      labels?: Record<string, string>;
    },
  ): Promise<void>;
}

export interface LifecycleAgentStorage {
  get(agentId: string): Promise<StoredAgentRecord | null>;
  upsert(record: StoredAgentRecord): Promise<void>;
}

export interface AgentLifecycleCommandDependencies {
  agentManager: LifecycleAgentManager;
  agentStorage: LifecycleAgentStorage;
  logger: Logger;
}

export async function cancelAgentRunCommand(
  dependencies: AgentLifecycleCommandDependencies,
  agentId: string,
): Promise<{ cancelled: boolean }> {
  const { agentManager, agentStorage, logger } = dependencies;
  const agent = agentManager.getAgent(agentId);
  if (!agent) {
    const record = await agentStorage.get(agentId);
    if (!record) {
      logger.trace({ agentId }, "cancelAgentRunCommand: agent not found");
      throw new Error(`Agent ${agentId} not found`);
    }
    return { cancelled: false };
  }

  const hasInFlightRun = agentManager.hasInFlightRun(agentId);
  if (!hasInFlightRun) {
    logger.trace(
      { agentId, lifecycle: agent.lifecycle, hasInFlightRun },
      "cancelAgentRunCommand: skipping because agent is not running",
    );
    return { cancelled: false };
  }

  logger.debug(
    { agentId, lifecycle: agent.lifecycle, hasInFlightRun },
    "cancelAgentRunCommand: interrupting",
  );
  const startedAt = Date.now();
  const cancellation = await agentManager.cancelAgentRun(agentId);
  logger.debug(
    { agentId, cancellation: cancellation.status, durationMs: Date.now() - startedAt },
    "cancelAgentRunCommand: cancelAgentRun completed",
  );

  if (cancellation.status === "refused") {
    logger.warn(
      { agentId },
      "cancelAgentRunCommand: reported running but no active run was cancelled",
    );
    throw new AgentRunCancellationError(agentId, "stop");
  }

  return { cancelled: cancellation.status === "settled" };
}

export interface ArchiveAgentResult {
  agentId: string;
  archivedAt: string;
  /** Null for an internal agent, which is closed and leaves no record behind. */
  record: StoredAgentRecord | null;
}

export async function archiveAgentCommand(
  dependencies: AgentLifecycleCommandDependencies,
  agentId: string,
  options?: { actorAgentId?: string },
): Promise<ArchiveAgentResult> {
  const { archivedAt } = options?.actorAgentId
    ? await dependencies.agentManager.archiveAgentForClient(agentId, {
        actorAgentId: options.actorAgentId,
      })
    : await dependencies.agentManager.archiveAgentForClient(agentId);
  const record = await dependencies.agentStorage.get(agentId);
  return { agentId, archivedAt, record };
}

export async function closeAgentCommand(
  dependencies: Pick<AgentLifecycleCommandDependencies, "agentManager">,
  agentId: string,
): Promise<void> {
  await dependencies.agentManager.closeAgent(agentId);
}

export interface UpdateAgentResult {
  accepted: boolean;
  error: string | null;
}

export async function updateAgentCommand(
  dependencies: Pick<AgentLifecycleCommandDependencies, "agentManager">,
  input: {
    agentId: string;
    name?: string;
    labels?: Record<string, string>;
    goalModeChange?: AgentGoalModeChange;
    goalEdit?: AgentGoalEdit;
    assertCanChangeGoalMode?: () => Promise<void>;
  },
): Promise<UpdateAgentResult> {
  if (input.goalEdit) {
    if (
      input.name !== undefined ||
      input.labels !== undefined ||
      input.goalModeChange ||
      !input.assertCanChangeGoalMode ||
      !dependencies.agentManager.setAgentGoalObjective
    )
      return { accepted: false, error: "AGENT_GOAL_EDIT_UNSUPPORTED" };
    await dependencies.agentManager.setAgentGoalObjective(
      input.agentId,
      input.goalEdit,
      input.assertCanChangeGoalMode,
    );
    return { accepted: true, error: null };
  }
  if (input.goalModeChange) {
    if (
      input.name !== undefined ||
      input.labels !== undefined ||
      !input.assertCanChangeGoalMode ||
      !dependencies.agentManager.setAgentGoalMode
    )
      return { accepted: false, error: "AGENT_GOAL_MODE_UNSUPPORTED" };
    await dependencies.agentManager.setAgentGoalMode(
      input.agentId,
      input.goalModeChange,
      input.assertCanChangeGoalMode,
    );
    return { accepted: true, error: null };
  }
  const title = input.name?.trim();
  const requested = withoutHostOnlyLabels(input.labels, "update");
  const labels = requested && Object.keys(requested).length > 0 ? requested : undefined;

  if (!title && !labels) {
    return {
      accepted: false,
      error: "Nothing to update (provide name and/or labels)",
    };
  }

  await dependencies.agentManager.updateAgentMetadata(input.agentId, {
    ...(title ? { title } : {}),
    ...(labels ? { labels } : {}),
  });

  return {
    accepted: true,
    error: null,
  };
}

export interface DetachAgentResult {
  agentId: string;
  record: StoredAgentRecord;
  live: boolean;
  previousParentAgentId: string | null;
}

export async function detachAgentCommand(
  dependencies: Pick<AgentLifecycleCommandDependencies, "agentManager">,
  agentId: string,
): Promise<DetachAgentResult> {
  const result = await dependencies.agentManager.detachAgent(agentId);
  return {
    agentId,
    ...result,
  };
}

export async function setAgentModeCommand(
  dependencies: Pick<AgentLifecycleCommandDependencies, "agentManager">,
  input: {
    agentId: string;
    modeId: string;
    /** Required: who is changing the mode. There is no default. */
    actor: ModeChangeActor;
    expectedProvider?: AgentProvider;
  },
): Promise<{ modeId: string; notice: AgentProviderNotice | null }> {
  const notice = await dependencies.agentManager.setAgentMode(
    input.agentId,
    input.modeId,
    input.actor,
    input.expectedProvider ? { expectedProvider: input.expectedProvider } : undefined,
  );
  return { modeId: input.modeId, notice };
}
