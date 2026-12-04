import { readAgentGoalSnapshot } from "@getpaseo/protocol/agent-goal";
import type { RuntimeInspectionReport } from "../../agent-session/agent-runtime-inspection/index.js";
import type { ManagedAgent } from "../../../server/agent/agent-manager.js";
import type { EngineeringRuntimePorts, NativeRuntimeTarget } from "./contracts.js";
import type { ProviderInstructionDelivery } from "../../providers/provider-instruction-delivery/index.js";

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const timestamp = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 60 && Number.isFinite(Date.parse(value));
const name = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_.-]{1,100}$/.test(value);

export function readInstructionDelivery(agent: ManagedAgent): ProviderInstructionDelivery | null {
  const value = record(agent.runtimeInfo?.extra?.["lyre.instructionDelivery"]);
  const statuses = {
    "native-custom-instruction-directory": "configured",
    "plugin-session-config": "provider-owned",
    unsupported: "unsupported",
  };
  if (
    !value ||
    value.version !== 1 ||
    value.scope !== "session" ||
    typeof value.channel !== "string" ||
    !Object.hasOwn(statuses, value.channel) ||
    value.status !== statuses[value.channel as keyof typeof statuses] ||
    value.nativeConsumption !== "unverified" ||
    value.sameTurnCompaction !== "unverified" ||
    (value.diagnostic !== undefined &&
      ![
        "PROVIDER_INSTRUCTIONS_UNSUPPORTED",
        "PROVIDER_INSTRUCTIONS_DISABLED",
        "PROVIDER_INSTRUCTIONS_COMMAND_UNQUALIFIED",
        "PROVIDER_INSTRUCTIONS_FILE_SYNTAX_UNSUPPORTED",
      ].includes(String(value.diagnostic)))
  )
    return null;
  return {
    version: 1,
    channel: value.channel as ProviderInstructionDelivery["channel"],
    status: value.status as ProviderInstructionDelivery["status"],
    scope: "session",
    nativeConsumption: "unverified",
    sameTurnCompaction: "unverified",
    ...(value.diagnostic
      ? { diagnostic: value.diagnostic as ProviderInstructionDelivery["diagnostic"] }
      : {}),
  };
}

function inspectionTools(value: unknown): RuntimeInspectionReport["tools"] | null {
  if (!Array.isArray(value) || value.length > 50) return null;
  const tools: RuntimeInspectionReport["tools"] = [];
  for (const raw of value) {
    const tool = record(raw);
    if (
      !tool ||
      !name(tool.name) ||
      !["succeeded", "failed"].includes(String(tool.outcome)) ||
      !timestamp(tool.observedAt)
    )
      return null;
    tools.push({
      name: tool.name,
      outcome: tool.outcome as "succeeded" | "failed",
      observedAt: tool.observedAt,
    });
  }
  return tools;
}
function inspectionInstructions(value: unknown): RuntimeInspectionReport["instructions"] | null {
  const instructions = record(value);
  if (
    !instructions ||
    !["reported", "unknown"].includes(String(instructions.status)) ||
    !Array.isArray(instructions.sources) ||
    instructions.sources.length > 100
  )
    return null;
  const sources: RuntimeInspectionReport["instructions"]["sources"] = [];
  for (const raw of instructions.sources) {
    const source = record(raw);
    if (
      !source ||
      !["project", "external"].includes(String(source.scope)) ||
      typeof source.label !== "string" ||
      source.label.length > 240 ||
      Array.from(source.label).some(
        (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
      )
    )
      return null;
    sources.push({ scope: source.scope as "project" | "external", label: source.label });
  }
  return { status: instructions.status as "reported" | "unknown", sources };
}
/** Uses only already-observed metadata, never getRuntimeInfo() or a version command. */
export function readNativeRuntimeInspection(agent: ManagedAgent): RuntimeInspectionReport | null {
  const value = record(agent.runtimeInfo?.extra?.["lyre.runtimeInspection"]);
  if (
    !value ||
    value.version !== 1 ||
    !agent.runtimeInfo?.sessionId ||
    value.sessionId !== agent.runtimeInfo.sessionId ||
    !timestamp(value.observedAt) ||
    !Array.isArray(value.configuredTools) ||
    value.configuredTools.length > 50 ||
    !value.configuredTools.every(name)
  )
    return null;
  const tools = inspectionTools(value.tools);
  const instructions = inspectionInstructions(value.instructions);
  if (!tools || !instructions) return null;
  return {
    version: 1,
    sessionId: value.sessionId as string,
    observedAt: value.observedAt,
    instructions,
    tools,
    configuredTools: [...value.configuredTools] as string[],
    ...(typeof value.engineVersion === "string" &&
    /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(value.engineVersion)
      ? { engineVersion: value.engineVersion }
      : {}),
  };
}
/** Amble's managed-goal state on the agent; absent on an agent that carries none. */
type AgentWithManagedGoal = ManagedAgent & {
  managedGoal?: { id: string; goal: { status: string } };
};
export function readRuntimeGoal(agent: AgentWithManagedGoal) {
  const native = readAgentGoalSnapshot(agent.runtimeInfo, agent.id);
  if (native && native.availability === "ready" && native.goal) {
    const id =
      native.workflowGoalId ??
      (native.goal.createdAt !== undefined ? `${native.threadId}:${native.goal.createdAt}` : null);
    return {
      id,
      status: native.goal.status,
      authority: native.engine === "managed" ? ("managed" as const) : ("native" as const),
    };
  }
  if (native && native.engine !== "managed")
    return { id: null, status: null, authority: "native" as const };
  if (agent.managedGoal)
    return {
      id: agent.managedGoal.id,
      status: agent.managedGoal.goal.status,
      authority: "managed" as const,
    };
  return { id: null, status: null, authority: "unknown" as const };
}
function readCanonicalRequest(page: NativeRuntimeTarget["page"], foregroundId: string | null) {
  const requests = page.rows.filter((row) => row.item.type === "user_message");
  const requestRow =
    foregroundId !== null
      ? requests.findLast(
          (row) => row.item.type === "user_message" && row.item.clientMessageId === foregroundId,
        )
      : requests.at(-1);
  const request = requestRow?.item.type === "user_message" ? requestRow.item : null;
  const requestId = request
    ? (request.clientMessageId ??
      request.messageId ??
      requestRow!.turnId ??
      `${page.epoch}:${requestRow!.seqStart}`)
    : null;
  return {
    request,
    requestId,
    requestTurnId: requestRow?.turnId ?? null,
    requestTimestamp: requestRow?.timestamp ?? null,
  };
}
function readNativeBinding(
  ports: EngineeringRuntimePorts,
  scope: NativeRuntimeTarget["scope"],
  nativeRun: ReturnType<EngineeringRuntimePorts["manager"]["getSongRunIdentity"]>,
  selection: ReturnType<typeof readCanonicalRequest>,
) {
  const accepted =
    !nativeRun && selection.requestTurnId
      ? ports.manager.readRunEvidenceAdmissionBinding?.(scope, {
          nativeTurnId: selection.requestTurnId,
          clientMessageId: selection.request?.clientMessageId ?? null,
        })
      : null;
  return {
    nativeRunToken: nativeRun?.runToken ?? accepted?.nativeRunToken ?? null,
    nativeTurnId: nativeRun?.turnId ?? accepted?.nativeTurnId ?? null,
  };
}
/** One bounded existing timeline page; no hydration, history-wide reads or runtime wake. */
export async function readNativeRuntimeTarget(
  ports: EngineeringRuntimePorts,
  agent: ManagedAgent,
): Promise<NativeRuntimeTarget | null> {
  const page = await ports.manager.fetchTimeline(agent.id, { direction: "tail", limit: 64 });
  if (page.rows.length > 64) throw new Error("AGENT_ENGINEERING_TIMELINE_LIMIT");
  const foreground = ports.manager.getCurrentForegroundRun(agent.id);
  const nativeRun = ports.manager.getSongRunIdentity(agent.id);
  const goal = readRuntimeGoal(agent);
  const foregroundId = foreground?.clientMessageId ?? null;
  const selection = readCanonicalRequest(page, foregroundId);
  // A known active native goal generation owns its continuations; an ordinary task uses its canonical request/run ID.
  const goalId = goal.id && goal.status !== "complete" ? goal.id : null;
  const runId = goalId
    ? `goal:${goalId}`
    : (foregroundId ?? nativeRun?.runToken ?? selection.requestId);
  if (!runId) return null;
  const scope = {
    computerId: ports.computerId,
    projectId: ports.projectId,
    workspaceId: ports.workspaceId,
    agentId: agent.id,
    runId,
  };
  return {
    scope,
    agent,
    page,
    ...selection,
    foregroundId,
    ...readNativeBinding(ports, scope, nativeRun, selection),
    goalId,
    goalStatus: goal.status,
    goalAuthority: goal.authority,
    intentTimestamp: agent.lastUserMessageAt?.getTime() ?? null,
  };
}
