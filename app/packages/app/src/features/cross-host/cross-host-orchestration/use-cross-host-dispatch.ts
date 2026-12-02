import { useCallback, useRef, useState } from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import {
  buildCrossHostDispatchRequests,
  runCrossHostDispatch,
  type CrossHostDelegationContext,
  type CrossHostDispatchClient,
  type CrossHostDispatchProblem,
  type CrossHostDispatchResult,
  type CrossHostWorkspaceRef,
} from "./dispatch";
import type { CrossHostOrchestratorClient } from "./orchestrator-plan";
import type { CrossHostDelegationAssignment } from "./plan";
import type { CrossHostTarget } from "./types";

class CrossHostToolAccessError extends Error {}

export function crossHostToolAccessFailure(error: unknown): string {
  return error instanceof CrossHostToolAccessError
    ? error.message
    : "Cross-host work could not start. Check the computer connections and try again. [CROSS_HOST_ACCESS_UNAVAILABLE]";
}

/** A planner/worker can be Free; only the selected initiating host is checked. */
export async function requireCrossHostToolAccess(serverId: string): Promise<void> {
  const client = getHostRuntimeStore().getClient(serverId);
  if (!client)
    throw new CrossHostToolAccessError(
      "The initiating computer is unavailable. Reconnect and try again. [CROSS_HOST_ACCESS_UNAVAILABLE]",
    );
  if (client.getLastServerInfoMessage()?.features?.crossHostToolAccess !== true) return;
  try {
    await client.checkCrossHostToolAccess();
  } catch (error) {
    if (error instanceof Error && error.message === "CROSS_HOST_PAID_REQUIRED")
      throw new CrossHostToolAccessError(
        "Cross-host tools require Amble Premium or above on the computer starting this work. [CROSS_HOST_PAID_REQUIRED]",
        { cause: error },
      );
    throw new CrossHostToolAccessError(
      "Cross-host tools are unavailable. Reconnect the initiating computer and try again. [CROSS_HOST_ACCESS_UNAVAILABLE]",
      { cause: error },
    );
  }
}

/**
 * The live client for the orchestrator round-trip on one host, or null when the
 * host has no connection. Kept beside the dispatch resolver so both use the same
 * runtime-owned clients rather than a second connection path.
 */
export function resolveOrchestratorClient(serverId: string): CrossHostOrchestratorClient | null {
  const client = getHostRuntimeStore().getClient(serverId);
  if (!client) return null;
  return {
    createAgent: (options) => client.createAgent(options),
    waitForFinish: (agentId, timeout) => client.waitForFinish(agentId, timeout),
  };
}

export interface CrossHostDispatchOutcome {
  status: "done";
  results: CrossHostDispatchResult[];
  problems: CrossHostDispatchProblem[];
}

export type CrossHostDispatchState =
  | { status: "idle" }
  | { status: "running" }
  | CrossHostDispatchOutcome;

export interface CrossHostDispatchRunInput {
  /** Stable per-reviewed-run id; each worker gets the same creation key on retry. */
  taskId: string;
  assignments: readonly CrossHostDelegationAssignment[];
  targets: readonly CrossHostTarget[];
  connectedServerIds: ReadonlySet<string>;
  workspaceByServer: ReadonlyMap<string, CrossHostWorkspaceRef | undefined>;
  /** Optional bounded device/main context prefixed to each worker prompt. */
  contextByServer?: ReadonlyMap<string, CrossHostDelegationContext>;
  /** Set when the user accepted a preflight peer-claim warning (WP1). */
  acknowledgePeerConflicts?: boolean;
}

/**
 * Runs a cross-host delegation plan against the live per-host clients. The
 * clients come from the host runtime at send time, so this adds no transport:
 * each host's normal `createAgent` path owns authorization and execution.
 */
export function useCrossHostDispatch(): {
  state: CrossHostDispatchState;
  run: (input: CrossHostDispatchRunInput) => Promise<CrossHostDispatchOutcome>;
} {
  const [state, setState] = useState<CrossHostDispatchState>({ status: "idle" });
  const previousRun = useRef<{
    taskId: string;
    results: Map<string, CrossHostDispatchResult>;
  } | null>(null);

  const run = useCallback(async (input: CrossHostDispatchRunInput) => {
    const plan = buildCrossHostDispatchRequests({
      assignments: input.assignments,
      targets: input.targets,
      connectedServerIds: input.connectedServerIds,
      workspaceByServer: input.workspaceByServer,
      ...(input.contextByServer ? { contextByServer: input.contextByServer } : {}),
    });
    if (previousRun.current?.taskId !== input.taskId)
      previousRun.current = { taskId: input.taskId, results: new Map() };
    const completed = previousRun.current.results;
    const keyFor = (serverId: string, slot: number) => `${serverId}:${slot}`;
    const pending = plan.requests.filter(
      (request) => completed.get(keyFor(request.serverId, request.slot))?.status !== "dispatched",
    );
    if (plan.requests.length === 0) {
      const outcome: CrossHostDispatchOutcome = {
        status: "done",
        results: [],
        problems: plan.problems,
      };
      setState(outcome);
      return outcome;
    }

    setState({ status: "running" });
    const store = getHostRuntimeStore();
    const retried = await runCrossHostDispatch({
      requests: pending,
      resolveClient: (serverId) => {
        const client = store.getClient(serverId);
        if (!client) return null;
        const dispatchClient: CrossHostDispatchClient = {
          supportsHostRemoteAccessPolicy:
            client.getLastServerInfoMessage()?.features?.hostRemoteAccessPolicy === true,
          createAgent: (options) => client.createAgent(options),
        };
        return dispatchClient;
      },
      clientMessageIdFor: (serverId, slot) => `${input.taskId}:${serverId}:${slot}`,
      ...(input.acknowledgePeerConflicts ? { acknowledgePeerConflicts: true } : {}),
    });
    for (const result of retried) completed.set(keyFor(result.serverId, result.slot), result);
    const results = plan.requests.flatMap((request) => {
      const result = completed.get(keyFor(request.serverId, request.slot));
      return result ? [result] : [];
    });
    const outcome: CrossHostDispatchOutcome = {
      status: "done",
      results,
      problems: plan.problems,
    };
    setState(outcome);
    return outcome;
  }, []);

  return { state, run };
}
