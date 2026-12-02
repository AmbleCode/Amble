import {
  SongResponsibilitySchema,
  type SongResponsibility,
  type SongResponsibilitiesResult,
} from "@getpaseo/protocol/song-responsibilities";
import type { StoredResponsibility } from "./contracts.js";
import { canonical, hash } from "./digest.js";
import { sourceRulePolicyDigest } from "./source-rules.js";
export const publicRecord = (record: StoredResponsibility): SongResponsibility => {
  const {
    authority: _authority,
    pendingNextWakeAt: _next,
    reportedWakeId: _reported,
    supersededScheduleId: _superseded,
    supersededRunId: _run,
    sourceRuleState: _ruleState,
    ...value
  } = record;
  return SongResponsibilitySchema.parse(value);
};
/** Retain the previous strict record contract for a peer without source-rule support. */
export function legacyBotsResponsibilityResult(
  result: SongResponsibilitiesResult,
): SongResponsibilitiesResult {
  const project = (record: SongResponsibility): SongResponsibility => {
    // COMPAT(botRunTarget): peers without source-rule support predate run placement.
    const { sourceRule: _rule, runOn: _runOn, ...older } = record;
    return older;
  };
  if (result.type === "snapshot") return { ...result, records: result.records.map(project) };
  if (result.type === "responsibility") return { ...result, record: project(result.record) };
  if (result.type === "recovery")
    return { ...result, record: result.record ? project(result.record) : null };
  return result;
}

export function assertStoredIdentity(record: StoredResponsibility, ownerId: string) {
  if (
    record.authority.ownerId !== ownerId ||
    canonical(record.authority.target) !== canonical(record.target) ||
    record.provider !== record.authority.provider ||
    record.model !== record.authority.model
  )
    throw new Error("invalid record");
  assertSourceRuleIdentity(record);
}
function assertSourceRuleIdentity(record: StoredResponsibility) {
  const rule = record.sourceRuleState;
  if (record.sourceRule) {
    if (
      !rule ||
      rule.policyDigest !== sourceRulePolicyDigest(record) ||
      (rule.baseline && rule.baseline.policyDigest !== rule.policyDigest)
    )
      throw new Error("invalid rule");
    if (
      rule.activeCheck &&
      (rule.activeCheck.deadlineAt <= rule.activeCheck.startedAt ||
        rule.activeCheck.deadlineAt > rule.activeCheck.startedAt + record.sourceRule.maxCheckMs ||
        rule.activeCheck.deadlineAt > Date.parse(record.budget.expiresAt))
    )
      throw new Error("invalid check deadline");
    const checkpoint = rule.checkpoint;
    if (
      checkpoint &&
      (checkpoint.digest !==
        hash(
          canonical({
            check: checkpoint.check,
            kind: checkpoint.kind,
            observations: checkpoint.observations,
          }),
        ) ||
        checkpoint.check.responsibilityId !== record.id ||
        checkpoint.check.policyDigest !== rule.policyDigest ||
        checkpoint.check.checkId !== rule.activeCheck?.checkId)
    )
      throw new Error("invalid checkpoint");
  } else if (rule) throw new Error("rule without policy");
}
