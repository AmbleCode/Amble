import { isDeepStrictEqual } from "node:util";

import { modeRestrictiveness } from "../../routing/amble-routing/index.js";

export const AGENT_MODE_ESCALATION_DENIED = "AGENT_MODE_ESCALATION_DENIED";

/**
 * Who is asking for a permission change. Every path that applies a mode, or a feature that
 * grants permissions, must state its actor: there is deliberately no default.
 *  - `agent`: an agent acting through its scoped tools; limited by its own tier.
 *  - `owner-connection`: an authenticated Owner/Developer connection (existing checks apply).
 *  - `internal`: the host itself, restoring or applying state that was already authorized.
 */
export type ModeChangeActor =
  | { kind: "agent"; callerAgentId: string }
  | { kind: "owner-connection" }
  | { kind: "internal" };

export const OWNER_CONNECTION_ACTOR: ModeChangeActor = { kind: "owner-connection" };
export const INTERNAL_ACTOR: ModeChangeActor = { kind: "internal" };

/** The actor for a tool session: an agent when it has a caller id, otherwise the owner side. */
export function actorForToolCaller(callerAgentId: string | undefined): ModeChangeActor {
  return callerAgentId ? { kind: "agent", callerAgentId } : OWNER_CONNECTION_ACTOR;
}

/** The mode metadata the guard needs; a structural subset of the provider's `AgentMode`. */
export interface GuardMode {
  id: string;
  colorTier?: string | undefined;
  permissionTier?: string | undefined;
  isUnattended?: boolean | undefined;
}

export interface GuardModeState {
  provider: string;
  currentModeId: string | null | undefined;
  modes: readonly GuardMode[] | undefined;
  /** Feature values the agent currently has (to notice an enabled auto-accept). */
  featureValues?: Readonly<Record<string, unknown>> | undefined;
}

export class AgentModeEscalationError extends Error {
  readonly code = AGENT_MODE_ESCALATION_DENIED;
  constructor(requested: string, reason?: string) {
    super(
      `${AGENT_MODE_ESCALATION_DENIED}: An agent cannot grant '${requested}' because ` +
        (reason ??
          "it asks for fewer approvals than the calling agent's own mode and the target's current mode") +
        ". Ask the person to change it in Amble.",
    );
    this.name = "AgentModeEscalationError";
  }
}

/** Provider modes whose ids carry no pattern but are known to ask first. */
const KNOWN_ASK_FIRST_IDS = new Set(["build"]);

/**
 * 1 = acts freely ... 4 = plan/read-only; null = unrecognised. `permissive` picks the loosest
 * signal, `restrictive` the strictest.
 */
function tier(
  modeId: string,
  modes: readonly GuardMode[] | undefined,
  pick: "permissive" | "restrictive",
): number | null {
  const meta = modes?.find((mode) => mode.id === modeId);
  const signals: number[] = [];
  const fromPattern = modeRestrictiveness({ id: modeId, colorTier: meta?.colorTier });
  if (fromPattern !== null) signals.push(fromPattern);
  const fromIdOnly = modeRestrictiveness({ id: modeId });
  if (fromIdOnly !== null) signals.push(fromIdOnly);
  if (meta?.isUnattended === true) signals.push(1);
  // A declared dangerous tier only ever tightens what may be requested; it grants no caller more.
  if (pick === "permissive" && meta?.permissionTier === "dangerous") signals.push(1);
  if (signals.length === 0 && KNOWN_ASK_FIRST_IDS.has(modeId)) signals.push(3);
  if (signals.length === 0) return null;
  return pick === "permissive" ? Math.min(...signals) : Math.max(...signals);
}

// Reviewed provider definitions: Claude/OMP fast_mode; Codex speed/plan collaboration;
// Cursor ACP fast and ACP thought-level thinking. Never infer safety from an id pattern.
// AgentFeature has no permission-impact declaration yet (F14b spec / proposed ADR-0115).
const HARMLESS_FEATURE_IDS = new Map<string, readonly string[]>([
  ["claude", ["fast_mode"]],
  ["codex", ["fast_mode", "service_tier", "plan_mode"]],
  ["omp", ["fast_mode"]],
  ["cursor", ["fast", "thinking"]],
  ["kimi", ["thinking"]],
]);

function featureIsOn(value: unknown): boolean {
  return value === true || value === "true";
}

/** Whether this setting may grant permissions; unknown semantics fail closed. */
export function featureGrantsPermissions(
  featureId: string,
  value: unknown,
  provider?: string,
): boolean {
  if (provider !== undefined && HARMLESS_FEATURE_IDS.get(provider)?.includes(featureId))
    return false;
  if (featureId === "auto_accept") return featureIsOn(value);
  // Even false/null/"off" can weaken an opaque setting (e.g. require_approval).
  return true;
}

function hasGrantingFeature(
  values: Readonly<Record<string, unknown>> | undefined,
  provider?: string,
): boolean {
  return Object.entries(values ?? {}).some(([id, value]) =>
    featureGrantsPermissions(id, value, provider),
  );
}

/** The loosest tier this agent may hand out: its mode, or 1 when it auto-accepts everything. */
export function callerCeiling(caller: GuardModeState): number {
  // Unknown feature values can be copied exactly, but are never proof of unrestricted authority.
  if (featureIsOn(caller.featureValues?.auto_accept)) return 1;
  // A caller reporting no mode, or an unrecognised one, counts as ask-first for ceiling purposes.
  return caller.currentModeId ? (tier(caller.currentModeId, caller.modes, "restrictive") ?? 3) : 3;
}

const DECLARED_TIERS = new Map([
  ["dangerous", 1],
  ["moderate", 2],
  ["safe", 3],
  ["planning", 4],
]);

/**
 * The tier a stored ceiling number encodes for a given requested mode (null/unknown => 0). A
 * provider's declared `permissionTier` classifies a mode nothing else recognises; beside another
 * signal the loosest one wins. It never raises what a caller may hand out (see `callerCeiling`).
 */
export function requestedTier(modeId: string, modes: readonly GuardMode[] | undefined): number {
  const known = tier(modeId, modes, "permissive");
  const declared = DECLARED_TIERS.get(
    modes?.find((mode) => mode.id === modeId)?.permissionTier ?? "",
  );
  if (declared === undefined) return known ?? 0;
  return known === null ? declared : Math.min(known, declared);
}

function withinCaller(
  requestedModeId: string,
  requested: number,
  target: Pick<GuardModeState, "provider">,
  caller: GuardModeState,
): boolean {
  // The caller's own mode may always be copied to its own provider. On another provider the same
  // id is a different mode, ranked like any other; an unrecognised one ranks 0 and is refused.
  if (requestedModeId === caller.currentModeId && caller.provider === target.provider) return true;
  return requested >= callerCeiling(caller);
}

/**
 * Throws unless an agent caller may put `requestedModeId` on the target (an existing agent,
 * or a new one when `existing` is false). An unrecognised id is the most permissive: it is
 * only granted when it equals the caller's or the target's current id.
 */
export function assertAgentModeChangeAllowed(input: {
  requestedModeId: string;
  caller: GuardModeState;
  target: GuardModeState;
  /** False for create-time checks: there is no current mode to compare with. */
  existing: boolean;
}): void {
  const { requestedModeId, caller, target } = input;
  if (input.existing && target.currentModeId && requestedModeId === target.currentModeId) return;
  const requested = requestedTier(requestedModeId, target.modes);
  if (input.existing && target.currentModeId) {
    const targetTier = tier(target.currentModeId, target.modes, "permissive");
    if (targetTier !== null && requested >= targetTier) return;
  }
  if (withinCaller(requestedModeId, requested, target, caller)) return;
  throw new AgentModeEscalationError(requestedModeId);
}

/**
 * Throws when an agent caller enables a permission-granting feature (such as auto-accept) on a
 * target unless the caller already acts that freely.
 */
export function assertAgentFeatureChangeAllowed(input: {
  featureId: string;
  value: unknown;
  caller: GuardModeState;
  target: GuardModeState | null;
}): void {
  if (
    !featureGrantsPermissions(
      input.featureId,
      input.value,
      input.target?.provider ?? input.caller.provider,
    )
  )
    return;
  const current = input.target?.featureValues?.[input.featureId];
  if (current !== undefined && Object.is(current, input.value)) return;
  if (
    input.target?.provider === input.caller.provider &&
    Object.hasOwn(input.caller.featureValues ?? {}, input.featureId) &&
    Object.is(input.caller.featureValues?.[input.featureId], input.value)
  )
    return;
  if (callerCeiling(input.caller) <= 1) return;
  throw new AgentModeEscalationError(input.featureId);
}

/** Builds the guard's view of a live managed agent (structural, to keep this feature decoupled). */
export function modeStateOfAgent(agent: {
  provider: string;
  currentModeId?: string | null;
  config?: {
    modeId?: string | null | undefined;
    featureValues?: Readonly<Record<string, unknown>> | undefined;
    providerOptions?: Readonly<Record<string, unknown>> | undefined;
  };
  /** Provider defaults merged with the agent's own options: what it is running with. */
  effectiveOptions?: Readonly<Record<string, unknown>> | undefined;
  availableModes?: readonly GuardMode[] | undefined;
}): GuardModeState {
  const currentModeId = agent.currentModeId ?? agent.config?.modeId ?? null;
  return {
    provider: agent.provider,
    currentModeId,
    modes: agent.availableModes,
    featureValues: withAutoAccept(agent, currentModeId),
  };
}

/**
 * Auto-accept now lives in the agent's options. It counts there as it did as a feature value,
 * except in a planning or read-only mode, which keeps its own ceiling.
 */
function withAutoAccept(
  agent: Parameters<typeof modeStateOfAgent>[0],
  currentModeId: string | null,
): Readonly<Record<string, unknown>> | undefined {
  const options = agent.effectiveOptions ?? agent.config?.providerOptions;
  if (!featureIsOn(options?.auto_accept)) return agent.config?.featureValues;
  if (currentModeId && tier(currentModeId, agent.availableModes, "restrictive") === 4)
    return agent.config?.featureValues;
  return { ...agent.config?.featureValues, auto_accept: true };
}

/** A resolver for the live agents a guard check may need. */
export interface GuardAgentLookup {
  getRoutingModeCeiling?(agentId: string): number | undefined;
  /** The Owner's switch for helpers. Absent means limited. */
  limitsHelperFreedom?(): boolean;
  getAgent(id: string): Parameters<typeof modeStateOfAgent>[0] | null;
}

/**
 * Whether the Owner leaves what this agent gives another agent to its own provider's safety
 * settings. What an agent gives itself is always checked.
 */
function othersUnlimited(lookup: GuardAgentLookup, callerAgentId: string, targetAgentId?: string) {
  return targetAgentId !== callerAgentId && lookup.limitsHelperFreedom?.() === false;
}

/** The guard's check for an actor changing an existing agent's mode. Unknown actors fail closed. */
export function assertActorMayChangeMode(
  actor: ModeChangeActor | undefined,
  lookup: GuardAgentLookup,
  targetAgentId: string,
  modeId: string,
): void {
  if (actor?.kind === "owner-connection" || actor?.kind === "internal") return;
  if (actor?.kind !== "agent") throw new AgentModeEscalationError(modeId);
  const caller = lookup.getAgent(actor.callerAgentId);
  if (!caller) throw new AgentModeEscalationError(modeId);
  if (othersUnlimited(lookup, actor.callerAgentId, targetAgentId)) return;
  const target = lookup.getAgent(targetAgentId);
  assertAgentModeChangeAllowed({
    requestedModeId: modeId,
    caller: modeStateOfAgent(caller),
    target: target
      ? modeStateOfAgent(target)
      : { provider: caller.provider, currentModeId: null, modes: undefined },
    existing: true,
  });
}

/** The guard's check for an actor changing a feature of an existing agent. */
export function assertActorMayChangeFeature(
  actor: ModeChangeActor | undefined,
  lookup: GuardAgentLookup,
  targetAgentId: string,
  featureId: string,
  value: unknown,
): void {
  if (actor?.kind === "owner-connection" || actor?.kind === "internal") return;
  if (actor?.kind !== "agent") throw new AgentModeEscalationError(`${featureId}`);
  const caller = lookup.getAgent(actor.callerAgentId);
  if (!caller) throw new AgentModeEscalationError(featureId);
  if (othersUnlimited(lookup, actor.callerAgentId, targetAgentId)) return;
  const target = lookup.getAgent(targetAgentId);
  assertAgentFeatureChangeAllowed({
    featureId,
    value,
    caller: modeStateOfAgent(caller),
    target: target ? modeStateOfAgent(target) : null,
  });
}

/** The guard's check for an actor creating an agent with an explicit mode and/or features. */
export function assertActorMayCreateWith(input: {
  actor: ModeChangeActor | undefined;
  lookup: GuardAgentLookup;
  provider: string;
  modeId?: string | undefined;
  modes?: readonly GuardMode[] | undefined;
  featureValues?: Readonly<Record<string, unknown>> | undefined;
}): void {
  const { actor, modeId } = input;
  if (actor?.kind === "owner-connection" || actor?.kind === "internal") return;
  const featureValues = withoutInheritedFromCaller(input, actor);
  const hasFeatures = hasGrantingFeature(featureValues, input.provider);
  if (modeId === undefined && !hasFeatures) return;
  if (actor?.kind !== "agent") throw new AgentModeEscalationError(modeId ?? "features");
  const caller = requireCaller(input.lookup, actor.callerAgentId, modeId ?? "features");
  if (othersUnlimited(input.lookup, actor.callerAgentId)) return;
  const callerState = modeStateOfAgent(caller);
  if (modeId !== undefined) {
    assertAgentModeChangeAllowed({
      requestedModeId: modeId,
      caller: callerState,
      target: { provider: input.provider, currentModeId: null, modes: input.modes },
      existing: false,
    });
  }
  for (const [featureId, value] of Object.entries(featureValues ?? {})) {
    assertAgentFeatureChangeAllowed({
      featureId,
      value,
      caller: callerState,
      target: { provider: input.provider, currentModeId: null, modes: input.modes },
    });
  }
}

/**
 * Drops options a same-provider child merely inherits: a key the calling agent's own
 * providerOptions already hold with a deep-equal value cannot escalate. Any other key, any
 * differing value, and every cross-provider child stay subject to the full check.
 */
function withoutInheritedFromCaller(
  input: {
    lookup: GuardAgentLookup;
    provider: string;
    featureValues?: Readonly<Record<string, unknown>> | undefined;
  },
  actor: ModeChangeActor | undefined,
): Readonly<Record<string, unknown>> | undefined {
  if (actor?.kind !== "agent" || !input.featureValues) return input.featureValues;
  const caller = input.lookup.getAgent(actor.callerAgentId);
  const held = caller?.config?.providerOptions;
  if (!caller || caller.provider !== input.provider || !held) return input.featureValues;
  return Object.fromEntries(
    Object.entries(input.featureValues).filter(
      ([key, value]) => !(Object.hasOwn(held, key) && isDeepStrictEqual(held[key], value)),
    ),
  );
}

function requireCaller(source: GuardAgentLookup, id: string, requested: string) {
  const agent = source.getAgent(id);
  if (!agent) throw new AgentModeEscalationError(requested);
  return agent;
}

/**
 * A schedule created by an agent is bounded by the creator's tier at creation: the result is
 * stored and enforced again when each run starts. `undefined` means no bound (owner-created).
 */
export function ceilingForNewSchedule(actor: ModeChangeActor, lookup: GuardAgentLookup) {
  if (actor.kind !== "agent") return undefined;
  const caller = lookup.getAgent(actor.callerAgentId);
  if (!caller) throw new AgentModeEscalationError("schedule");
  const state = modeStateOfAgent(caller);
  if (
    state.currentModeId &&
    (tier(state.currentModeId, state.modes, "restrictive") === 4 ||
      state.modes?.some((mode) => mode.id === state.currentModeId && mode.colorTier === "planning"))
  )
    return 4;
  return Math.max(callerCeiling(state), lookup.getRoutingModeCeiling?.(actor.callerAgentId) ?? 1);
}

/** Throws when a stored schedule config would run above its creator's ceiling. */
export function assertScheduleWithinCeiling(input: {
  ceiling: number | undefined;
  provider?: string | undefined;
  modeId?: string | undefined;
  featureValues?: Readonly<Record<string, unknown>> | undefined;
}): void {
  const { ceiling } = input;
  if (ceiling === undefined || ceiling <= 1) return;
  if (input.modeId !== undefined && requestedTier(input.modeId, undefined) < ceiling) {
    throw new AgentModeEscalationError(input.modeId);
  }
  if (hasGrantingFeature(input.featureValues, input.provider))
    throw new AgentModeEscalationError("features");
}
