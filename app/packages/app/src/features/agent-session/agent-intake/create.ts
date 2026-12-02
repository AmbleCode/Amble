import type { AgentSessionConfig } from "@getpaseo/protocol/agent-types";
import {
  resolveAgentIntake,
  type AgentIntakeForgeSearchClient,
  type ResolveAgentIntakeOptions,
} from "./resolve";
import type { AgentIntakeResolution, AgentIntakeResolved, AgentIntakeUnavailable } from "./types";

/**
 * The subset of the existing agent-creation path intake reuses. The feature
 * never builds its own creation path; it composes this narrow surface so it is
 * testable without a live daemon.
 */
export interface AgentIntakeCreateClient {
  createAgent(options: {
    config: AgentSessionConfig;
    workspaceId?: string;
    initialPrompt?: string;
    clientMessageId?: string;
    confirmRemoteAgent?: boolean;
  }): Promise<{ id: string }>;
}

export interface CreateAgentTaskFromIntakeOptions {
  config: AgentSessionConfig;
  resolution: AgentIntakeResolution;
  workspaceId?: string;
  clientMessageId?: string;
  /** Passed through to the existing create path; defaults to true for a user action. */
  confirmRemoteAgent?: boolean;
}

export class AgentIntakeUnavailableError extends Error {
  readonly code: AgentIntakeUnavailable["code"];
  constructor(failure: AgentIntakeUnavailable) {
    super(failure.message);
    this.name = "AgentIntakeUnavailableError";
    this.code = failure.code;
  }
}

/**
 * Create an ordinary agent task seeded with the resolved reference. No extra
 * grant, label or capability is attached: the prompt is the only thing intake
 * contributes, and the host's normal create path owns everything else.
 */
export async function createAgentTaskFromIntake(
  client: AgentIntakeCreateClient,
  options: CreateAgentTaskFromIntakeOptions,
): Promise<{ agentId: string }> {
  const { resolution } = options;
  if (resolution.status !== "resolved") {
    throw new AgentIntakeUnavailableError(resolution);
  }
  const agent = await client.createAgent({
    config: options.config,
    ...(options.workspaceId ? { workspaceId: options.workspaceId } : {}),
    initialPrompt: resolution.seed.prompt,
    ...(options.clientMessageId ? { clientMessageId: options.clientMessageId } : {}),
    confirmRemoteAgent: options.confirmRemoteAgent ?? true,
  });
  return { agentId: agent.id };
}

/** The full daemon surface intake composes: forge search plus agent creation. */
export interface AgentIntakeClient extends AgentIntakeForgeSearchClient, AgentIntakeCreateClient {}

export interface CreateAgentTaskFromSourceOptions extends Omit<
  ResolveAgentIntakeOptions,
  "client"
> {
  config: AgentSessionConfig;
  workspaceId?: string;
  clientMessageId?: string;
  confirmRemoteAgent?: boolean;
}

export type AgentIntakeTaskResult =
  | {
      readonly status: "created";
      readonly agentId: string;
      readonly resolution: AgentIntakeResolved;
    }
  | AgentIntakeUnavailable;

/**
 * Turn a raw linked source (issue/change-request URL or team message) into an
 * ordinary agent task in one step: resolve the source and its bounded summary
 * through the existing forge providers, then create the task through the
 * existing agent-creation path.
 *
 * This is the acceptance-shaped entry ("from a linked PR/issue/message the user
 * can create an agent task"). Resolution failures and a host creation failure
 * are returned as typed denials instead of thrown; the only thing intake
 * contributes to the task is the bounded seed prompt.
 */
export async function createAgentTaskFromSource(
  client: AgentIntakeClient,
  options: CreateAgentTaskFromSourceOptions,
): Promise<AgentIntakeTaskResult> {
  const resolution = await resolveAgentIntake(toResolveOptions(client, options));
  if (resolution.status !== "resolved") {
    return resolution;
  }
  try {
    const { agentId } = await createAgentTaskFromIntake(client, {
      config: options.config,
      resolution,
      ...(options.workspaceId ? { workspaceId: options.workspaceId } : {}),
      ...(options.clientMessageId ? { clientMessageId: options.clientMessageId } : {}),
      ...(options.confirmRemoteAgent !== undefined
        ? { confirmRemoteAgent: options.confirmRemoteAgent }
        : {}),
    });
    return { status: "created", agentId, resolution };
  } catch {
    return {
      status: "unavailable",
      code: "create_failed",
      message: "The host could not create the agent task. Check the host connection and try again.",
      ...(resolution.reference?.host ? { host: resolution.reference.host } : {}),
    };
  }
}

function toResolveOptions(
  client: AgentIntakeClient,
  options: CreateAgentTaskFromSourceOptions,
): ResolveAgentIntakeOptions {
  return {
    client,
    cwd: options.cwd,
    text: options.text,
    remoteUrl: options.remoteUrl ?? null,
    label: options.label ?? null,
    reference: options.reference ?? null,
    forge: options.forge ?? null,
    ...(options.limit !== undefined ? { limit: options.limit } : {}),
  };
}
