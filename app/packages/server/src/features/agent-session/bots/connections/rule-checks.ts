import { SOURCE_SNAPSHOT_HASH_DOMAIN } from "@getpaseo/protocol/bots-compat-aliases";
import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import type { BotConnectionContentResult } from "@getpaseo/protocol/bot-connections";
import { botsJson } from "../../../../integrations/bot-mcp/index.js";

const id = z.string().min(1).max(120);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.number().int().safe().nonnegative();
export const RuleContextSchema = z
  .strictObject({
    policyDigest: digest,
    checkId: id,
    runId: id,
    deadlineAt: revision,
    sourceSlots: z
      .array(z.strictObject({ slot: id, sourceSeal: digest }))
      .min(1)
      .max(8),
  })
  .superRefine((value, ctx) => {
    if (
      new Set(value.sourceSlots.map((row) => row.slot)).size !== value.sourceSlots.length ||
      new Set(value.sourceSlots.map((row) => row.sourceSeal)).size !== value.sourceSlots.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate source slot" });
  });
export const RuleCheckIdentitySchema = z.strictObject({
  responsibilityId: id,
  revision,
  wakeId: id,
  runId: id,
  policyDigest: digest,
  checkId: id,
});
const RuleAssignmentSchema = z.strictObject({
  slot: id,
  sourceSeal: digest,
  actionId: id,
  effectSequence: revision,
  /** Written only after the action result save has resolved before deadline. */
  committedAt: revision.nullable(),
});
export const StoredRuleCheckSchema = z.strictObject({
  check: RuleCheckIdentitySchema,
  deadlineAt: revision,
  requestedBy: z.string().min(1).max(240),
  assignments: z.array(RuleAssignmentSchema).min(1).max(8),
  acknowledgement: digest.nullable(),
});
export type BotsConnectionRuleContext = Readonly<
  Omit<z.infer<typeof RuleContextSchema>, "sourceSlots"> & {
    sourceSlots: ReadonlyArray<Readonly<{ slot: string; sourceSeal: string }>>;
  }
>;
export type BotsConnectionRuleCheckIdentity = z.infer<typeof RuleCheckIdentitySchema>;
export type StoredRuleCheck = z.infer<typeof StoredRuleCheckSchema>;
export interface BotsConnectionRuleObservation {
  slot: string;
  seal: string;
  actionId: string;
  effectSequence: number;
  fingerprint: string;
  result: BotConnectionContentResult;
  assertCurrent(): void;
}
export interface BotsConnectionRuleCheckResult {
  check: Readonly<BotsConnectionRuleCheckIdentity>;
  observations: ReadonlyArray<Readonly<BotsConnectionRuleObservation>>;
  assertCurrent(): void;
}
export interface BotsConnectionRuleCheckAcknowledgement {
  check: Readonly<BotsConnectionRuleCheckIdentity>;
  checkpointId: string;
  checkpointDigest: string;
  completionId: string;
  completionDigest: string;
  observations: ReadonlyArray<
    Readonly<{
      slot: string;
      sourceSeal: string;
      actionId: string;
      effectSequence: number;
      fingerprint: string;
    }>
  >;
  /** Exact durable checkpoint/report plus current owner base proof; no IO, reentry or stale source epoch. */
  assertCommitted(): void;
}
export const RuleAcknowledgementSchema = z.strictObject({
  check: RuleCheckIdentitySchema,
  checkpointId: z.string().min(1).max(200),
  checkpointDigest: digest,
  completionId: z.string().min(1).max(512),
  completionDigest: digest,
  observations: z
    .array(
      z.strictObject({
        slot: id,
        sourceSeal: digest,
        actionId: id,
        effectSequence: revision,
        fingerprint: digest,
      }),
    )
    .min(1)
    .max(8),
});
/** Only complete bounded snapshots qualify; conservatively exclude every redacted snapshot. */
export function ruleResultEligible(
  result: BotConnectionContentResult | null,
): result is BotConnectionContentResult {
  return (
    !!result &&
    !result.isError &&
    !result.truncated &&
    !result.incomplete &&
    !!result.text.trim() &&
    !/\[redacted\]/i.test(result.text) &&
    (result.contentKinds ?? []).every((kind) => kind === "text" || kind === "structured")
  );
}
export function ruleResultFingerprint(secret: string, result: BotConnectionContentResult) {
  return createHmac("sha256", secret)
    .update(SOURCE_SNAPSHOT_HASH_DOMAIN)
    .update(
      botsJson(
        {
          comparisonVersion: 1,
          text: result.text,
          contentKinds: [...new Set(result.contentKinds ?? ["text"])].sort(),
        },
        100000,
      ),
    )
    .digest("hex");
}
export function ruleAcknowledgementDigest(value: z.infer<typeof RuleAcknowledgementSchema>) {
  return createHash("sha256")
    .update(
      botsJson(
        {
          ...value,
          observations: [...value.observations].sort((a, b) => {
            if (a.slot < b.slot) return -1;
            if (a.slot > b.slot) return 1;
            return 0;
          }),
        },
        100000,
      ),
    )
    .digest("hex");
}
export function ruleActionPinned(checks: StoredRuleCheck[], actionId: string) {
  return checks.some(
    (check) =>
      !check.acknowledgement &&
      check.assignments.some((assignment) => assignment.actionId === actionId),
  );
}
