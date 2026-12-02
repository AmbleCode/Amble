import { BotsResponsibilityError } from "./contracts.js";
import type { StoredResponsibility } from "./contracts.js";
import { hash, canonical } from "./digest.js";

export interface SourceRulePolicy {
  mode: "scheduled-source-change";
  comparisonVersion: 1;
  everyMs: number;
  maxUnchangedEveryMs: number;
}
/** Stable reviewed intent; operational revision/wake/run and display name are excluded. */
export function sourceRulePolicyDigest(record: StoredResponsibility): string {
  return hash(
    canonical({
      authority: record.authority,
      objective: record.objective,
      updateCriteria: record.updateCriteria,
      sources: record.sourceCeiling,
      budget: record.budget,
      policy: record.sourceRule,
    }),
  );
}
export function sourceRuleSlots(record: Pick<StoredResponsibility, "sourceCeiling">) {
  return record.sourceCeiling
    .map(({ seal }) => ({
      slot: `source-${hash(seal)}`,
      sourceSeal: seal,
    }))
    .sort(compareSourceSlots);
}
function compareSourceSlots(left: { slot: string }, right: { slot: string }) {
  if (left.slot < right.slot) return -1;
  if (left.slot > right.slot) return 1;
  return 0;
}
export function reviewedSourceRuleState(record: StoredResponsibility) {
  if (!record.sourceRule) return undefined;
  assertSourceRulePolicy(record.sourceRule);
  const slots = sourceRuleSlots(record);
  const operations = record.sourceCeiling.map((source) =>
    canonical({
      target: source.target,
      serverName: source.serverName,
      operation: source.operation,
    }),
  );
  if (new Set(operations).size !== operations.length) invalid();
  checkedExpectedSlots(slots.map(({ slot, sourceSeal }) => ({ slot, seal: sourceSeal })));
  const policyDigest = sourceRulePolicyDigest(record);
  if (record.sourceRuleState?.policyDigest === policyDigest) return record.sourceRuleState;
  return { policyDigest, baseline: null, unchangedCount: 0, activeCheck: null, checkpoint: null };
}
export interface SourceRuleBaseline {
  policyDigest: string;
  comparisonVersion: 1;
  sources: Array<{ slot: string; seal: string; fingerprint: string }>;
}
export interface SourceRuleObservation {
  slot: string;
  seal: string;
  actionId: string;
  effectSequence: number;
  fingerprint: string;
  /** Supplied by the trusted committed-observation getter, never RPC/model data. */
  assertCurrent(): void;
}
export interface SourceRuleDecision {
  kind: "initial-baseline" | "unchanged" | "changed";
  baseline: SourceRuleBaseline;
  observationReceipts: Array<{ slot: string; actionId: string; effectSequence: number }>;
  /** Host-only proof retained through the atomic baseline+trigger commit. */
  assertCurrent(): void;
}
const MAX_SOURCES = 8;
const MAX_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const isDigest = (value: string) => /^[a-f0-9]{64}$/.test(value);
const invalid = (): never => {
  throw new BotsResponsibilityError("SONG_RESPONSIBILITY_INVALID");
};
const stale = (): never => {
  throw new BotsResponsibilityError("SONG_RESPONSIBILITY_STALE");
};
export function assertSourceRulePolicy(policy: SourceRulePolicy): void {
  if (
    policy.mode !== "scheduled-source-change" ||
    policy.comparisonVersion !== 1 ||
    !Number.isSafeInteger(policy.everyMs) ||
    policy.everyMs < 60_000 ||
    policy.everyMs > MAX_INTERVAL_MS ||
    !Number.isSafeInteger(policy.maxUnchangedEveryMs) ||
    policy.maxUnchangedEveryMs < policy.everyMs ||
    policy.maxUnchangedEveryMs > MAX_INTERVAL_MS
  )
    invalid();
}
function checkedExpectedSlots(slots: ReadonlyArray<{ slot: string; seal: string }>) {
  if (!slots.length || slots.length > MAX_SOURCES) invalid();
  const seen = new Set<string>();
  const seals = new Set<string>();
  for (const slot of slots) {
    if (!slot.slot || !slot.seal || seen.has(slot.slot) || seals.has(slot.seal)) invalid();
    seen.add(slot.slot);
    seals.add(slot.seal);
  }
  return new Map(slots.map((slot) => [slot.slot, slot.seal]));
}
function assertAssignedObservation(
  expected: Map<string, string>,
  observation: SourceRuleObservation,
  seen: Set<string>,
  actions: Set<string>,
) {
  if (
    expected.get(observation.slot) !== observation.seal ||
    seen.has(observation.slot) ||
    !observation.actionId ||
    actions.has(observation.actionId) ||
    !Number.isSafeInteger(observation.effectSequence) ||
    observation.effectSequence < 1 ||
    !isDigest(observation.fingerprint)
  )
    stale();
}
/**
 * Compares only trusted, complete, host-assigned receipts. The gateway must
 * already prove exact current rule/wake/run/slot and successful eligible data.
 * This pure step cannot make a network call or advance persistence.
 */
export function compareSourceRuleObservation(input: {
  policyDigest: string;
  expectedSlots: ReadonlyArray<{ slot: string; seal: string }>;
  previous: SourceRuleBaseline | null;
  observations: ReadonlyArray<SourceRuleObservation>;
}): SourceRuleDecision {
  if (!isDigest(input.policyDigest)) invalid();
  const expected = checkedExpectedSlots(input.expectedSlots);
  if (input.observations.length !== expected.size) stale();
  const seen = new Set<string>();
  const actions = new Set<string>();
  for (const observation of input.observations) {
    observation.assertCurrent();
    assertAssignedObservation(expected, observation, seen, actions);
    seen.add(observation.slot);
    actions.add(observation.actionId);
  }
  const sources = input.observations
    .map(({ slot, seal, fingerprint }) => ({ slot, seal, fingerprint }))
    .sort(compareSourceSlots);
  const baseline: SourceRuleBaseline = {
    policyDigest: input.policyDigest,
    comparisonVersion: 1,
    sources,
  };
  let kind: SourceRuleDecision["kind"] = "initial-baseline";
  const prior = input.previous;
  if (prior && prior.policyDigest === input.policyDigest) {
    if (prior.comparisonVersion !== 1 || prior.sources.length !== expected.size) stale();
    const priorSlots = new Map(prior.sources.map((source) => [source.slot, source]));
    if (priorSlots.size !== expected.size) stale();
    for (const source of sources) {
      const old = priorSlots.get(source.slot);
      if (!old || old.seal !== source.seal || !isDigest(old.fingerprint)) stale();
    }
    kind = sources.every(
      (source) => priorSlots.get(source.slot)!.fingerprint === source.fingerprint,
    )
      ? "unchanged"
      : "changed";
  }
  const retainedChecks = input.observations.map((observation) => {
    const check = observation.assertCurrent;
    return () => check.call(observation);
  });
  const assertCurrent = () => {
    for (const check of retainedChecks) check();
  };
  assertCurrent();
  return {
    assertCurrent,
    kind,
    baseline,
    observationReceipts: input.observations.map(({ slot, actionId, effectSequence }) => ({
      slot,
      actionId,
      effectSequence,
    })),
  };
}
export type SourceRuleNextCheck =
  | { kind: "next"; at: string; unchangedCount: number; intervalMs: number }
  | { kind: "stopped"; reason: "wake-budget-exhausted" | "expired" | "no-slot-before-expiry" };

/** Called only by the host after a committed report AND canonical success. */
export function sourceRuleNextCheck(input: {
  policy: SourceRulePolicy;
  decision: SourceRuleDecision["kind"];
  unchangedCount: number;
  wakesUsed: number;
  maxWakes: number;
  expiresAt: string;
  now: number;
}): SourceRuleNextCheck {
  assertSourceRulePolicy(input.policy);
  if (
    !Number.isSafeInteger(input.unchangedCount) ||
    input.unchangedCount < 0 ||
    !Number.isSafeInteger(input.wakesUsed) ||
    input.wakesUsed < 0 ||
    !Number.isSafeInteger(input.maxWakes) ||
    input.maxWakes < 1 ||
    input.maxWakes > 10_000 ||
    !Number.isSafeInteger(input.now) ||
    input.now < 0 ||
    !["initial-baseline", "unchanged", "changed"].includes(input.decision)
  )
    invalid();
  const expiry = Date.parse(input.expiresAt);
  if (!Number.isFinite(expiry)) invalid();
  if (input.wakesUsed >= input.maxWakes)
    return { kind: "stopped", reason: "wake-budget-exhausted" };
  const unchangedCount =
    input.decision === "unchanged" ? Math.min(input.unchangedCount + 1, 31) : 0;
  const intervalMs = Math.min(
    input.policy.maxUnchangedEveryMs,
    input.policy.everyMs * 2 ** unchangedCount,
  );
  if (input.now >= expiry) return { kind: "stopped", reason: "expired" };
  const at = input.now + intervalMs;
  if (!Number.isSafeInteger(at) || at >= expiry)
    return { kind: "stopped", reason: "no-slot-before-expiry" };
  return { kind: "next", at: new Date(at).toISOString(), unchangedCount, intervalMs };
}
