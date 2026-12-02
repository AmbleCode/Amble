import { z } from "zod";
import type { OrchestrationModelRef } from "@getpaseo/protocol/messages";
import type { CrossHostDelegationAssignment, CrossHostDeviceContext } from "./plan";

export interface CrossHostPlanHostDescriptor extends CrossHostDeviceContext {
  /** Configured sub-agent models for this host; may be empty. */
  models: readonly OrchestrationModelRef[];
}

/** JSON schema handed to the host's createAgent so the plan is machine-readable. */
export const CROSS_HOST_ORCHESTRATOR_OUTPUT_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    assignments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          serverId: { type: "string" },
          prompt: { type: "string" },
        },
        required: ["serverId", "prompt"],
        additionalProperties: false,
      },
    },
  },
  required: ["assignments"],
  additionalProperties: false,
};

function formatDeviceLine(device: CrossHostDeviceContext): string {
  const parts = [`${device.serverId} (${device.displayName})`];
  if (device.platform) parts.push(`[${device.platform}]`);
  if (device.project) parts.push(`project ${device.project}`);
  if (device.workspace) parts.push(`workspace ${device.workspace}`);
  if (device.branch) parts.push(`branch ${device.branch}`);
  return `- ${parts.join(" · ")}`;
}

/**
 * Bounded planning instruction. It names the exact host ids the orchestrator
 * may use, describes what each computer is and is working on, requires one
 * assignment per device, and forbids tool use so the planner stays a single
 * cheap turn instead of reading files and running commands before answering.
 */
export function buildOrchestratorPlanPrompt(input: {
  task: string;
  hosts: readonly CrossHostPlanHostDescriptor[];
  /** The computer coordinating the run; its work context is shared for alignment. */
  main?: CrossHostDeviceContext;
}): string {
  const lines = [
    "You are planning work across several computers.",
    "Split the task below into one or more concrete assignments, one per computer that should act.",
    "Use only the computer ids listed here; never invent an id.",
    "Do not read files, run commands, ask questions, or use any tools. Answer from the task description alone.",
    "Keep each assignment self-contained and concise.",
    "Assign work that fits each computer's platform and what it is currently working on.",
    "",
  ];
  if (input.main) {
    lines.push("Coordinating computer (main):", formatDeviceLine(input.main), "");
  }
  lines.push("Target computers:");
  for (const host of input.hosts) {
    const models = host.models.map((model) => `${model.provider}/${model.model}`).join(", ");
    lines.push(`${formatDeviceLine(host)}${models ? ` · models ${models}` : ""}`);
  }
  lines.push(
    "",
    "Task:",
    input.task.trim(),
    "",
    'Reply with JSON only: {"assignments":[{"serverId":"<listed id>","prompt":"<what that computer should do>"}]}.',
  );
  return lines.join("\n");
}

const AssignmentSchema = z.object({
  serverId: z.string().min(1),
  prompt: z.string(),
});

const PlanSchema = z.object({
  assignments: z.array(AssignmentSchema),
});

export type CrossHostPlanParseResult =
  | { status: "parsed"; assignments: CrossHostDelegationAssignment[] }
  | { status: "invalid"; reason: "no-json" | "bad-shape" | "no-known-hosts" };

/**
 * Extract the first JSON object from model output. Handles a bare object, a
 * fenced block, or prose wrapped around the object without trusting the model
 * to have produced clean JSON.
 */
export function extractJsonObject(text: string | null | undefined): unknown {
  if (!text) return null;
  const withoutFences = text.replace(/```(?:json)?/gi, "").trim();
  const candidates = [withoutFences];
  const firstBrace = withoutFences.indexOf("{");
  const lastBrace = withoutFences.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(withoutFences.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

/**
 * Parse and validate the orchestrator's plan. Assignments naming a host the
 * user did not select, or carrying an empty prompt, are dropped; if nothing
 * valid remains the plan is rejected so dispatch cannot run on invented hosts.
 */
export function parseOrchestratorPlan(
  raw: string | null | undefined,
  allowedHostIds: ReadonlySet<string>,
): CrossHostPlanParseResult {
  const object = extractJsonObject(raw);
  if (object === null) return { status: "invalid", reason: "no-json" };
  const parsed = PlanSchema.safeParse(object);
  if (!parsed.success) return { status: "invalid", reason: "bad-shape" };
  const assignments: CrossHostDelegationAssignment[] = [];
  const assignedHosts = new Set<string>();
  for (const assignment of parsed.data.assignments) {
    const serverId = assignment.serverId.trim();
    const prompt = assignment.prompt.trim();
    if (!serverId || !prompt) continue;
    if (!allowedHostIds.has(serverId)) continue;
    if (assignedHosts.has(serverId)) return { status: "invalid", reason: "bad-shape" };
    assignedHosts.add(serverId);
    assignments.push({ serverId, prompt });
  }
  if (assignments.length === 0) return { status: "invalid", reason: "no-known-hosts" };
  return { status: "parsed", assignments };
}

/** The narrow client surface the orchestrator round-trip needs. */
export interface CrossHostOrchestratorClient {
  createAgent(options: {
    provider: string;
    cwd: string;
    model?: string;
    workspaceId: string;
    initialPrompt: string;
    outputSchema: Record<string, unknown>;
    clientMessageId: string;
    confirmRemoteAgent: boolean;
    /** Keep the planner ephemeral: no persisted session, hidden, no notifications. */
    internal: boolean;
  }): Promise<{ id: string }>;
  waitForFinish(
    agentId: string,
    timeout?: number,
  ): Promise<{ status: string; lastMessage: string | null; error: string | null }>;
}

export type CrossHostOrchestratorResult =
  | CrossHostPlanParseResult
  | { status: "unavailable"; message: string };

/** A plan should be a single short turn; do not wait on a stalled provider forever. */
export const CROSS_HOST_PLAN_TIMEOUT_MS = 60_000;

/**
 * Ask the configured orchestrator model for a cross-host plan. It runs one
 * internal, non-persisted agent on the orchestrator host with a strict output
 * schema and a bounded timeout, then parses the reply. Every failure is a typed
 * result, not a thrown error, so the caller can fall back or report it.
 */
export async function requestOrchestratorAssignments(input: {
  client: CrossHostOrchestratorClient;
  task: string;
  hosts: readonly CrossHostPlanHostDescriptor[];
  main?: CrossHostDeviceContext;
  orchestrator: OrchestrationModelRef;
  workspace: { id: string; cwd: string };
  clientMessageId: string;
  timeoutMs?: number;
}): Promise<CrossHostOrchestratorResult> {
  const prompt = buildOrchestratorPlanPrompt({
    task: input.task,
    hosts: input.hosts,
    ...(input.main ? { main: input.main } : {}),
  });
  let agentId: string;
  try {
    const agent = await input.client.createAgent({
      provider: input.orchestrator.provider,
      cwd: input.workspace.cwd,
      model: input.orchestrator.model,
      workspaceId: input.workspace.id,
      initialPrompt: prompt,
      outputSchema: CROSS_HOST_ORCHESTRATOR_OUTPUT_SCHEMA,
      clientMessageId: input.clientMessageId,
      confirmRemoteAgent: true,
      internal: true,
    });
    agentId = agent.id;
  } catch (error) {
    return { status: "unavailable", message: toMessage(error) };
  }

  let finish: { status: string; lastMessage: string | null; error: string | null };
  try {
    finish = await input.client.waitForFinish(
      agentId,
      input.timeoutMs ?? CROSS_HOST_PLAN_TIMEOUT_MS,
    );
  } catch (error) {
    return { status: "unavailable", message: toMessage(error) };
  }
  if (finish.status !== "idle") {
    return {
      status: "unavailable",
      message: finish.error ?? `Orchestrator did not finish (${finish.status})`,
    };
  }
  const allowedHostIds = new Set(input.hosts.map((host) => host.serverId));
  return parseOrchestratorPlan(finish.lastMessage, allowedHostIds);
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
