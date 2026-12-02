import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { OrchestrationModelRef } from "@getpaseo/protocol/messages";
import { hostDisplayName } from "@/hosts/host-display-name";
import { findModelByReference } from "@/provider-selection/model-catalog";
import { MAX_CROSS_HOST_MODELS, MAX_CROSS_HOST_TARGETS, type CrossHostTarget } from "./types";

export function formatCrossHostModelRef(ref: OrchestrationModelRef): string {
  return `${ref.provider}/${ref.model}`;
}

function sameRef(left: OrchestrationModelRef, right: OrchestrationModelRef): boolean {
  return left.provider === right.provider && left.model === right.model;
}

function isValidRef(ref: OrchestrationModelRef): boolean {
  return ref.provider.trim().length > 0 && ref.model.trim().length > 0;
}

function normalizeModels(models: readonly OrchestrationModelRef[]): OrchestrationModelRef[] {
  const next: OrchestrationModelRef[] = [];
  for (const ref of models) {
    if (!isValidRef(ref)) continue;
    if (next.some((existing) => sameRef(existing, ref))) continue;
    next.push({ provider: ref.provider, model: ref.model });
    if (next.length >= MAX_CROSS_HOST_MODELS) break;
  }
  return next;
}

/** Cap, dedupe and trim a persisted or freshly edited selection. */
export function normalizeCrossHostTargets(targets: readonly CrossHostTarget[]): CrossHostTarget[] {
  const seenHosts = new Set<string>();
  const next: CrossHostTarget[] = [];
  for (const target of targets) {
    const serverId = target.serverId.trim();
    if (!serverId || seenHosts.has(serverId)) continue;
    seenHosts.add(serverId);
    next.push({ serverId, models: normalizeModels(target.models) });
    if (next.length >= MAX_CROSS_HOST_TARGETS) break;
  }
  return next;
}

export function toggleCrossHostTarget(
  targets: readonly CrossHostTarget[],
  serverId: string,
): CrossHostTarget[] {
  const normalized = normalizeCrossHostTargets(targets);
  const trimmed = serverId.trim();
  if (!trimmed) return normalized;
  const existing = normalized.find((target) => target.serverId === trimmed);
  if (existing) {
    return normalized.filter((target) => target.serverId !== trimmed);
  }
  if (normalized.length >= MAX_CROSS_HOST_TARGETS) return normalized;
  return [...normalized, { serverId: trimmed, models: [] }];
}

export function removeCrossHostTarget(
  targets: readonly CrossHostTarget[],
  serverId: string,
): CrossHostTarget[] {
  const trimmed = serverId.trim();
  return normalizeCrossHostTargets(targets).filter((target) => target.serverId !== trimmed);
}

function withTargetModels(
  targets: readonly CrossHostTarget[],
  serverId: string,
  replace: (target: CrossHostTarget) => OrchestrationModelRef[],
): CrossHostTarget[] {
  const next: CrossHostTarget[] = [];
  for (const target of targets) {
    next.push(
      target.serverId === serverId
        ? { serverId: target.serverId, models: replace(target) }
        : target,
    );
  }
  return next;
}

export function setCrossHostTargetModels(
  targets: readonly CrossHostTarget[],
  serverId: string,
  models: readonly OrchestrationModelRef[],
): CrossHostTarget[] {
  const normalized = normalizeCrossHostTargets(targets);
  const trimmed = serverId.trim();
  if (!trimmed) return normalized;
  return withTargetModels(normalized, trimmed, () => normalizeModels(models));
}

export function addCrossHostTargetModel(
  targets: readonly CrossHostTarget[],
  serverId: string,
  ref: OrchestrationModelRef,
): CrossHostTarget[] {
  const normalized = normalizeCrossHostTargets(targets);
  const trimmed = serverId.trim();
  const target = normalized.find((entry) => entry.serverId === trimmed);
  if (!target || !isValidRef(ref)) return normalized;
  if (target.models.some((existing) => sameRef(existing, ref))) return normalized;
  if (target.models.length >= MAX_CROSS_HOST_MODELS) return normalized;
  return withTargetModels(normalized, trimmed, (entry) => [
    ...entry.models,
    { provider: ref.provider, model: ref.model },
  ]);
}

export function removeCrossHostTargetModel(
  targets: readonly CrossHostTarget[],
  serverId: string,
  ref: OrchestrationModelRef,
): CrossHostTarget[] {
  const trimmed = serverId.trim();
  return withTargetModels(normalizeCrossHostTargets(targets), trimmed, (target) =>
    target.models.filter((existing) => !sameRef(existing, ref)),
  );
}

export interface CrossHostCandidate {
  serverId: string;
  displayName: string;
  selected: boolean;
  connected: boolean;
}

/**
 * Bounded, shareable description of one computer's situation: what it is and
 * what it is currently working on. It is context for planning and delegation,
 * not authority; no file paths or credentials belong here.
 */
export interface CrossHostDeviceContext {
  serverId: string;
  displayName: string;
  platform: string | null;
  project: string | null;
  workspace: string | null;
  branch: string | null;
}

/**
 * The computers this client can offer as delegation targets: every registered
 * host except the orchestrator itself. Disconnected hosts stay listed so an
 * existing selection is visible and editable, but they cannot receive work.
 */
export function resolveCrossHostCandidates(input: {
  hosts: readonly { serverId: string; label?: string | null; hostname?: string | null }[];
  primaryServerId: string;
  connectedServerIds: ReadonlySet<string>;
  targets: readonly CrossHostTarget[];
}): CrossHostCandidate[] {
  const selected = new Set(input.targets.map((target) => target.serverId));
  return input.hosts
    .filter((host) => host.serverId !== input.primaryServerId)
    .map((host) => ({
      serverId: host.serverId,
      displayName: hostDisplayName(host),
      selected: selected.has(host.serverId),
      connected: input.connectedServerIds.has(host.serverId),
    }))
    .sort((left, right) => {
      if (left.connected !== right.connected) return left.connected ? -1 : 1;
      return left.displayName.localeCompare(right.displayName);
    });
}

export function isCrossHostModelAvailable(
  entries: readonly ProviderSnapshotEntry[] | undefined,
  ref: OrchestrationModelRef,
): boolean {
  const entry = entries?.find((candidate) => candidate.provider === ref.provider);
  if (!entry || !entry.enabled || entry.status !== "ready") return false;
  return findModelByReference(entry.models ?? null, ref.model) !== null;
}

export function findUnavailableCrossHostModels(
  entries: readonly ProviderSnapshotEntry[] | undefined,
  refs: readonly OrchestrationModelRef[],
): OrchestrationModelRef[] {
  return refs.filter((ref) => !isCrossHostModelAvailable(entries, ref));
}

export interface CrossHostDelegationAssignment {
  serverId: string;
  prompt: string;
}

export type CrossHostDelegationProblem =
  | { kind: "host-not-selected"; serverId: string }
  | { kind: "host-disconnected"; serverId: string }
  | { kind: "empty-prompt"; serverId: string };

export interface CrossHostDelegation {
  serverId: string;
  /** Index of the selected subagent model on this device. */
  slot: number;
  model: OrchestrationModelRef | null;
  prompt: string;
}

export interface CrossHostDelegationPlan {
  delegations: CrossHostDelegation[];
  problems: CrossHostDelegationProblem[];
}

/**
 * Bind an orchestrator's assignments to concrete delegation targets. Fails
 * closed: an assignment to a host that is not selected or not connected becomes
 * a problem instead of a delegation, so dispatch never sends work to a computer
 * the user did not choose.
 */
export function buildCrossHostDelegationPlan(input: {
  assignments: readonly CrossHostDelegationAssignment[];
  targets: readonly CrossHostTarget[];
  connectedServerIds: ReadonlySet<string>;
}): CrossHostDelegationPlan {
  const targetsByServer = new Map(
    normalizeCrossHostTargets(input.targets).map((target) => [target.serverId, target]),
  );
  const delegations: CrossHostDelegation[] = [];
  const problems: CrossHostDelegationProblem[] = [];

  for (const assignment of input.assignments) {
    const serverId = assignment.serverId.trim();
    const prompt = assignment.prompt.trim();
    if (!prompt) {
      problems.push({ kind: "empty-prompt", serverId });
      continue;
    }
    const target = targetsByServer.get(serverId);
    if (!target) {
      problems.push({ kind: "host-not-selected", serverId });
      continue;
    }
    if (!input.connectedServerIds.has(serverId)) {
      problems.push({ kind: "host-disconnected", serverId });
      continue;
    }
    if (target.models.length === 0) {
      delegations.push({ serverId, slot: 0, model: null, prompt });
    } else {
      for (const [slot, model] of target.models.entries()) {
        delegations.push({ serverId, slot, model, prompt });
      }
    }
  }

  return { delegations, problems };
}
