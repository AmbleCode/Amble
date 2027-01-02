import { currentLabelKey, earlierLabelKey } from "@getpaseo/protocol/amble-labels";
import type { AgentAddress } from "@getpaseo/protocol/addresses";
import { PARENT_AGENT_ID_LABEL, PARENT_SERVER_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import {
  DEFAULT_AGENT_PROTECTIONS,
  type AgentProtections,
} from "@getpaseo/protocol/agent-protections";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";

import {
  createAgentCallerPolicy,
  type AgentCallerPolicy,
  type CeilingTarget,
  type CreateAgentCallerPolicyInput,
} from "../../../server/agent/agent-caller-policy.js";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentProvider,
} from "../../../server/agent/agent-sdk-types.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import { PaseoToolInputError } from "../../../server/agent/tools/types.js";
import { CROSS_HOST_CHILD_LABEL_PREFIX } from "../../cross-host/cross-host-agent-bridge/composition.js";
import {
  actorForToolCaller,
  assertActorMayCreateWith,
} from "../../agent-session/agent-mode-guard/index.js";
import { ambleGatesOff } from "../amble-permissions/index.js";

type Labels = Record<string, string>;

export interface AgentProtectionGateInput {
  callerAgentId?: string;
  serverId?: string;
  /** Read on every check so the Owner's change applies at once. Absent means the defaults. */
  protections?: () => AgentProtections;
  agentManager: Pick<AgentManager, "getAgent" | "effectiveOptionsFor">;
  agentStorage: Pick<AgentStorage, "get" | "listAll">;
  providerSnapshotManager: CreateAgentCallerPolicyInput["providerSnapshotManager"];
  /** Labels of an agent on another computer; undefined when it cannot be read. */
  lookupRemoteLabels?: (address: AgentAddress) => Promise<Labels | undefined>;
}

/** A mode id no provider declares: only an unattended caller is within its ceiling. */
const BEYOND_ANY_CEILING = "amble:beyond-ceiling";
const LASTING_ACTION = /always|session|remember|persist|forever|project|user/i;
const RESERVED_PREFIXES = ["paseo.", "lyre."];
/** Documented for agents to set on their own helpers; scheduling information only. */
const AGENT_WRITABLE_LABELS = new Set(["lyre.dispatch.ownership"]);
/** Labels an agent may set on its helper only to a value that gives the helper no more freedom. */
const AGENT_TIGHTENING_VALUES = new Map([
  ["lyre.keys.autofailover", new Set(["false"])],
  ["lyre.limits.policy", new Set(["ask", "wait"])],
]);

/** Labels that say who started whom. The lineage switches rely on them. */
function isLineageLabel(key: string): boolean {
  return (
    key === earlierLabelKey(PARENT_AGENT_ID_LABEL) ||
    key === earlierLabelKey(PARENT_SERVER_ID_LABEL) ||
    key.startsWith(earlierLabelKey(CROSS_HOST_CHILD_LABEL_PREFIX))
  );
}

function isInternalLabel(key: string, value: string): boolean {
  if (!RESERVED_PREFIXES.some((prefix) => key.startsWith(prefix))) return false;
  if (AGENT_WRITABLE_LABELS.has(key)) return false;
  return !AGENT_TIGHTENING_VALUES.get(key)?.has(String(value).trim().toLowerCase());
}

export interface CrossHostRequestInput {
  operation: string;
  serverId?: string;
  agentId?: string;
  provider?: string;
  settings?: { modeId?: string; model?: string; thinkingOptionId?: string };
  response?: { behavior: "allow" | "deny"; selectedActionId?: string };
}

export function createAgentProtectionGate(input: AgentProtectionGateInput) {
  const { callerAgentId, agentManager, agentStorage } = input;
  const policy: AgentCallerPolicy = createAgentCallerPolicy(input);
  const localServerId = input.serverId ?? "self";
  /** Owner-side tool sessions have no caller and are never restricted. */
  const on = (key: keyof AgentProtections): boolean =>
    Boolean(callerAgentId) && (input.protections?.() ?? DEFAULT_AGENT_PROTECTIONS)[key];

  /** The switches Paseo has no counterpart for, which "Amble permissions" off sets aside. */
  const applies = async (
    key: "limitHelperFreedom" | "manageOwnAgentsOnly" | "protectOwnerSchedules",
  ): Promise<boolean> => on(key) && !(await ambleGatesOff(callerAgentId));

  const lookupLabels = async (address: AgentAddress) =>
    input.lookupRemoteLabels?.(address).catch(() => undefined);

  function assertLabels(labels: Labels | undefined): void {
    if (!labels) return;
    const lineage = on("manageOwnAgentsOnly") || on("approveOwnAgentsOnly");
    const internal = on("protectInternalLabels");
    const refused = Object.keys(labels).filter((raw) => {
      // Judge every label by its earlier spelling, which the lists here use.
      const key = earlierLabelKey(raw.trim()).toLowerCase();
      return (
        (internal && isInternalLabel(key, labels[raw] ?? "")) || (lineage && isLineageLabel(key))
      );
    });
    if (refused.length > 0)
      throw new PaseoToolInputError(
        `Agents cannot write labels Amble manages: ${refused.join(", ")}`,
      );
  }

  /**
   * With the switch on, helpers never get more freedom than the agent asking. An agent never
   * raises its own freedom, whatever the switch says.
   */
  async function assertHelperFreedom(
    target: CeilingTarget,
    ownerSelectedMode?: string,
  ): Promise<void> {
    if (await applies("limitHelperFreedom"))
      await policy.assertWithinCeiling(target, ownerSelectedMode);
    else if ("agentId" in target) await policy.assertSelfWithinCeiling(target);
  }

  async function assertMayManage(agentId: string, action: string): Promise<void> {
    if (await applies("manageOwnAgentsOnly"))
      await policy.assertLineage({ agentId, lookupLabels }, "self-or-descendant", action);
  }

  async function canSeeRequestsOf(agent: { id: string; labels?: Labels }): Promise<boolean> {
    if (!on("approveOwnAgentsOnly")) return true;
    return policy.isDescendant({
      agentId: agent.id,
      labels: agent.labels,
      lookupLabels,
    });
  }

  /** Whether the caller already acts without asking, so nothing is beyond its freedom. */
  async function callerIsUnattended(): Promise<boolean> {
    const caller = agentManager.getAgent(callerAgentId!);
    if (!caller) return false;
    try {
      await policy.assertWithinCeiling({
        agentId: caller.id,
        modeId: BEYOND_ANY_CEILING,
      });
      return true;
    } catch (error) {
      if (error instanceof PaseoToolInputError) return false;
      throw error;
    }
  }

  async function assertMayRespond(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
  ): Promise<void> {
    if (!on("approveOwnAgentsOnly")) return;
    await policy.assertLineage(
      { agentId, lookupLabels },
      "descendant",
      "respond to permissions for",
    );
    // Paseo checks lineage only; the limit on what an approval may grant is Amble's.
    if (response.behavior !== "allow" || (await ambleGatesOff(callerAgentId))) return;
    const agent = agentManager.getAgent(agentId);
    const modeId = modeGrantedBy(
      agent?.pendingPermissions.get(requestId),
      response,
      agent?.currentModeId ?? undefined,
    );
    if (modeId === undefined) return;
    try {
      await policy.assertWithinCeiling({ agentId, modeId });
    } catch (error) {
      if (!(error instanceof PaseoToolInputError)) throw error;
      throw new PaseoToolInputError(
        "This approval would give the agent more freedom than you have. Deny it, approve it once without extra choices, or leave it for the person to answer in Amble.",
      );
    }
  }

  /** Editing, resuming or running a schedule must not run work more freely than the caller. */
  async function assertMayRunSchedule(target: StoredSchedule["target"]): Promise<void> {
    if (!(await applies("protectOwnerSchedules"))) return;
    if (target.type === "new-agent") {
      const { config } = target;
      await policy.assertWithinCeiling({
        provider: config.provider,
        cwd: config.cwd,
        modeId: config.modeId,
        providerOptions: config.providerOptions ?? config.featureValues,
        // Mirrors the run itself: unattended unless a stricter creator bounded it.
        resolveUnattended: config.modeCeiling === undefined || config.modeCeiling <= 1,
      });
      return;
    }
    if (target.agentId === callerAgentId) return;
    const live = agentManager.getAgent(target.agentId);
    const stored = live ? null : await agentStorage.get(target.agentId);
    const agent = live ?? stored;
    if (!agent) return;
    await policy.assertWithinCeiling({
      provider: agent.provider,
      cwd: agent.cwd,
      modeId: live?.currentModeId ?? stored?.lastModeId ?? undefined,
      providerOptions: live?.effectiveOptions ?? agent.config?.providerOptions ?? undefined,
      availableModes: live?.availableModes,
    });
  }

  /**
   * The caller policy with the switches applied, for the connected-computer path. A destination
   * cannot see the caller, so labels, freedom and mode changes are checked before routing.
   */
  const callerPolicy = {
    assertMutableLabels: assertLabels,
    async assertLineage(...args: Parameters<AgentCallerPolicy["assertLineage"]>): Promise<void> {
      if (await applies("manageOwnAgentsOnly")) await policy.assertLineage(...args);
    },
    assertWithinCeiling: assertHelperFreedom,
    /** The guard's own refusal of settings that grant permissions, as a local create applies it. */
    async assertRemoteSettings(request: {
      provider: AgentProvider;
      modeId?: string;
      features?: Record<string, unknown>;
    }): Promise<void> {
      if (!(await applies("limitHelperFreedom"))) return;
      assertActorMayCreateWith({
        actor: actorForToolCaller(callerAgentId),
        lookup: agentManager,
        provider: request.provider,
        modeId: request.modeId,
        featureValues: request.features,
      });
    },
  };

  /** Whether the caller, or an agent it started, started that agent on another computer. */
  async function startedElsewhere(serverId: string, agentId: string): Promise<boolean> {
    if (serverId === localServerId) return policy.isDescendant({ agentId, lookupLabels });
    const holds = (labels: Labels | undefined) =>
      Object.entries(labels ?? {}).some(([key, value]) => {
        if (!currentLabelKey(key).startsWith(CROSS_HOST_CHILD_LABEL_PREFIX)) return false;
        const child = parseChildLink(value);
        return child?.serverId === serverId && child.agentId === agentId;
      });
    if (holds(agentManager.getAgent(callerAgentId!)?.labels)) return true;
    for (const record of await agentStorage.listAll()) {
      const labels = agentManager.getAgent(record.id)?.labels ?? record.labels;
      if (!holds(labels)) continue;
      if (record.id === callerAgentId) return true;
      if (await policy.isDescendant({ agentId: record.id, labels, lookupLabels })) return true;
    }
    const remote = await lookupLabels({ serverId, agentId });
    if (!remote) return false;
    return policy.isDescendant({
      agentId,
      serverId,
      labels: remote,
      lookupLabels,
    });
  }

  /**
   * `cross_host_agent` reaches the other computer on the Owner's connection, so the caller's
   * limits are applied here. Returns the request to send: a same-provider helper that names no
   * mode takes the caller's, as it would on this computer.
   */
  async function checkCrossHostRequest<T extends CrossHostRequestInput>(
    request: T,
    caller: { provider: string; currentModeId?: string | null },
  ): Promise<T> {
    if (request.operation === "create") {
      const provider = request.provider ?? caller.provider;
      await assertHelperFreedom({
        provider,
        modeId: request.settings?.modeId,
        inheritFromSameProvider: true,
        isRemote: true,
      });
      const inherit =
        request.settings?.modeId === undefined &&
        provider === caller.provider &&
        caller.currentModeId &&
        !(await callerIsUnattended());
      return inherit
        ? {
            ...request,
            settings: { ...request.settings, modeId: caller.currentModeId! },
          }
        : request;
    }
    if (request.operation !== "respond" || !on("approveOwnAgentsOnly")) return request;
    if (!request.serverId || !request.agentId) return request;
    if (!(await startedElsewhere(request.serverId, request.agentId)))
      throw new PaseoToolInputError(
        `Agent ${callerAgentId} is not allowed to respond to permissions for agent ${request.agentId}: target must be a descendant agent`,
      );
    // Plan, mode and lasting choices are all picked by action id; their effect is not visible here.
    if (
      request.response?.behavior === "allow" &&
      request.response.selectedActionId !== undefined &&
      !(await ambleGatesOff(callerAgentId)) &&
      !(await callerIsUnattended())
    )
      throw new PaseoToolInputError(
        "This choice could give the agent more freedom than you have. Deny it, or leave it for the person to answer in Amble.",
      );
    return request;
  }

  return {
    assertLabels,
    assertHelperFreedom,
    assertMayManage,
    canSeeRequestsOf,
    assertMayRespond,
    assertMayRunSchedule,
    callerPolicy,
    checkCrossHostRequest,
  };
}

export type AgentProtectionGate = ReturnType<typeof createAgentProtectionGate>;

function parseChildLink(value: string): { serverId?: unknown; agentId?: unknown } | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The mode to hold an approval to, or undefined when allowing it changes nothing lasting. A
 * lasting or unreadable grant is reported as beyond every ceiling.
 */
function modeGrantedBy(
  request: AgentPermissionRequest | undefined,
  response: Extract<AgentPermissionResponse, { behavior: "allow" }>,
  currentModeId: string | undefined,
): string | undefined {
  const action = response.selectedActionId;
  if (response.updatedPermissions?.length) return BEYOND_ANY_CEILING;
  if (action !== undefined && LASTING_ACTION.test(action)) return BEYOND_ANY_CEILING;
  if (chosenOptionKind(request, action) === "allow_always") return BEYOND_ANY_CEILING;
  if (!request) return undefined;
  // Rewriting a tool call before allowing it runs something the target never asked for.
  if (request.kind === "tool" && response.updatedInput !== undefined) return BEYOND_ANY_CEILING;
  if (request.kind === "mode") return BEYOND_ANY_CEILING;
  if (request.kind !== "plan") return undefined;
  if (
    action === "implement_resume" ||
    request.actions?.find((entry) => entry.id === action)?.intent === "implement_resume"
  )
    return BEYOND_ANY_CEILING;
  // Approving a Claude plan moves it to accept edits; other providers keep their mode.
  return request.provider === "claude" ? "acceptEdits" : currentModeId;
}

/** ACP providers offer their own choices; without a selection they allow once if they can. */
function chosenOptionKind(
  request: AgentPermissionRequest | undefined,
  action: string | undefined,
): unknown {
  const options = request?.metadata?.options;
  if (!Array.isArray(options)) return undefined;
  const entries = options as Array<{ optionId?: unknown; kind?: unknown }>;
  if (action !== undefined) return entries.find((entry) => entry.optionId === action)?.kind;
  if (entries.some((entry) => entry.kind === "allow_once")) return "allow_once";
  return entries.find((entry) => entry.kind === "allow_always")?.kind;
}
