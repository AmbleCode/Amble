import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import {
  buildCrossHostDelegationPlan,
  type CrossHostDelegationAssignment,
  type CrossHostDeviceContext,
} from "./plan";
import type { CrossHostTarget } from "./types";

/** A workspace on one peer host: its id and the directory the agent runs in. */
export interface CrossHostWorkspaceRef {
  id: string;
  cwd: string;
}

/**
 * What a delegated worker is told about itself and about the coordinating
 * computer. Sharing main's project/workspace/branch lets a worker align with
 * work already happening on main instead of guessing.
 */
export interface CrossHostDelegationContext {
  main: CrossHostDeviceContext;
  device: CrossHostDeviceContext;
}

function describeDeviceWhere(device: CrossHostDeviceContext): string {
  const where: string[] = [];
  if (device.project) where.push(`project ${device.project}`);
  if (device.workspace) {
    where.push(`workspace ${device.workspace}${device.branch ? `@${device.branch}` : ""}`);
  }
  return where.length > 0 ? ` in ${where.join(", ")}` : "";
}

export function formatDelegationContext(context: CrossHostDelegationContext): string {
  const deviceKind = context.device.platform ? `${context.device.platform} computer` : "computer";
  return [
    `You are the ${deviceKind} "${context.device.displayName}"${describeDeviceWhere(context.device)}.`,
    `Main computer "${context.main.displayName}" is coordinating${describeDeviceWhere(context.main)}.`,
    "Do the work below, then reply with a short result summary. Do not delegate further.",
  ].join(" ");
}

/** Prefix an assignment with its bounded device/main context. */
export function frameDelegationPrompt(prompt: string, context: CrossHostDelegationContext): string {
  return `${formatDelegationContext(context)}\n\n${prompt.trim()}`;
}

export type CrossHostDispatchProblem =
  | { kind: "host-not-selected"; serverId: string }
  | { kind: "host-disconnected"; serverId: string }
  | { kind: "empty-prompt"; serverId: string }
  | { kind: "missing-model"; serverId: string }
  | { kind: "missing-workspace"; serverId: string }
  | { kind: "worker-limit"; serverId: string };

export interface CrossHostDispatchRequest {
  serverId: string;
  slot: number;
  provider: AgentProvider;
  model: string;
  prompt: string;
  cwd: string;
  workspaceId: string;
}

export interface CrossHostDispatchPlan {
  requests: CrossHostDispatchRequest[];
  problems: CrossHostDispatchProblem[];
}

export const MAX_CROSS_HOST_WORKERS = 16;

/**
 * Turn orchestrator assignments into concrete per-host `createAgent` requests.
 *
 * A request needs a selected, connected host, a configured model (createAgent
 * requires a provider), and a workspace on that host (createAgent requires a
 * cwd). Anything missing becomes a problem instead of a request, so the
 * dispatcher never invents a target the user did not choose.
 */
export function buildCrossHostDispatchRequests(input: {
  assignments: readonly CrossHostDelegationAssignment[];
  targets: readonly CrossHostTarget[];
  connectedServerIds: ReadonlySet<string>;
  workspaceByServer: ReadonlyMap<string, CrossHostWorkspaceRef | undefined>;
  /** Optional bounded device/main context prefixed to each worker prompt. */
  contextByServer?: ReadonlyMap<string, CrossHostDelegationContext>;
}): CrossHostDispatchPlan {
  const delegationPlan = buildCrossHostDelegationPlan({
    assignments: input.assignments,
    targets: input.targets,
    connectedServerIds: input.connectedServerIds,
  });
  const requests: CrossHostDispatchRequest[] = [];
  const problems: CrossHostDispatchProblem[] = [...delegationPlan.problems];

  for (const delegation of delegationPlan.delegations) {
    if (requests.length >= MAX_CROSS_HOST_WORKERS) {
      if (
        !problems.some(
          (problem) => problem.kind === "worker-limit" && problem.serverId === delegation.serverId,
        )
      )
        problems.push({ kind: "worker-limit", serverId: delegation.serverId });
      continue;
    }
    if (!delegation.model) {
      problems.push({ kind: "missing-model", serverId: delegation.serverId });
      continue;
    }
    const workspace = input.workspaceByServer.get(delegation.serverId);
    if (!workspace || !workspace.cwd.trim()) {
      problems.push({ kind: "missing-workspace", serverId: delegation.serverId });
      continue;
    }
    const context = input.contextByServer?.get(delegation.serverId);
    requests.push({
      serverId: delegation.serverId,
      slot: delegation.slot,
      provider: delegation.model.provider,
      model: delegation.model.model,
      prompt: context ? frameDelegationPrompt(delegation.prompt, context) : delegation.prompt,
      cwd: workspace.cwd,
      workspaceId: workspace.id,
    });
  }

  return { requests, problems };
}

/** The narrow `createAgent` surface dispatch composes. */
export interface CrossHostDispatchClient {
  /** Older hosts keep their established create-agent request shape. */
  supportsHostRemoteAccessPolicy?: boolean;
  createAgent(options: {
    provider: AgentProvider;
    cwd: string;
    model: string;
    workspaceId: string;
    initialPrompt: string;
    clientMessageId: string;
    idempotencyKey: string;
    confirmRemoteAgent: boolean;
    crossHostOrchestration?: true;
    /** Set when the user accepted a preflight peer-claim warning (WP1). */
    acknowledgePeerConflicts?: boolean;
  }): Promise<{ id: string }>;
}

export type CrossHostDispatchResult =
  | {
      status: "dispatched";
      serverId: string;
      slot: number;
      provider: AgentProvider;
      model: string;
      agentId: string;
    }
  | {
      status: "failed";
      serverId: string;
      slot: number;
      provider: AgentProvider;
      model: string;
      message: string;
    };

/**
 * Create one agent per request. Failures are isolated to their host so one
 * unreachable or refusing computer cannot cancel the others; the caller always
 * gets one result per request.
 */
export async function runCrossHostDispatch(input: {
  requests: readonly CrossHostDispatchRequest[];
  resolveClient: (serverId: string) => CrossHostDispatchClient | null;
  clientMessageIdFor: (serverId: string, slot: number) => string;
  /** Set when the user accepted a preflight peer-claim warning (WP1). */
  acknowledgePeerConflicts?: boolean;
}): Promise<CrossHostDispatchResult[]> {
  return Promise.all(
    input.requests.map(async (request): Promise<CrossHostDispatchResult> => {
      const client = input.resolveClient(request.serverId);
      if (!client) {
        return {
          status: "failed",
          serverId: request.serverId,
          slot: request.slot,
          provider: request.provider,
          model: request.model,
          message: "Host client unavailable",
        };
      }
      try {
        const workerId = input.clientMessageIdFor(request.serverId, request.slot);
        const agent = await client.createAgent({
          provider: request.provider,
          cwd: request.cwd,
          model: request.model,
          workspaceId: request.workspaceId,
          initialPrompt: request.prompt,
          clientMessageId: workerId,
          idempotencyKey: workerId,
          confirmRemoteAgent: true,
          ...(client.supportsHostRemoteAccessPolicy
            ? { crossHostOrchestration: true as const }
            : {}),
          ...(input.acknowledgePeerConflicts ? { acknowledgePeerConflicts: true } : {}),
        });
        return {
          status: "dispatched",
          serverId: request.serverId,
          slot: request.slot,
          provider: request.provider,
          model: request.model,
          agentId: agent.id,
        };
      } catch (error) {
        return {
          status: "failed",
          serverId: request.serverId,
          slot: request.slot,
          provider: request.provider,
          model: request.model,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );
}
