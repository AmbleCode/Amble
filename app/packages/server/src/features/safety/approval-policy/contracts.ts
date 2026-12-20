// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  MAX_RULE_ID_LENGTH,
  MAX_RULE_VALUE_LENGTH,
  MAX_SITE_INPUT_LENGTH,
  MAX_TOOL_VALUE_LENGTH,
  validateRuleValue,
} from "./policy.js";

export {
  ApprovalPolicyError,
  ASK_TTL_MS,
  MAX_RULE_ID_LENGTH,
  MAX_RULE_VALUE_LENGTH,
  MAX_SITE_INPUT_LENGTH,
  MAX_TOOL_VALUE_LENGTH,
} from "./policy.js";

export const MAX_RULES_PER_DECISION = 200;
export const MAX_POLICY_FILE_BYTES = 1024 * 1024;
export const MAX_STORE_PENDING = 32;

export const ApprovalModeSchema = z.enum(["ask", "auto", "never"]);
export type ApprovalMode = z.infer<typeof ApprovalModeSchema>;

export const ApprovalRuleKindSchema = z.enum(["tool", "site"]);
export type ApprovalRuleKind = z.infer<typeof ApprovalRuleKindSchema>;

export const ApprovalRuleDecisionSchema = z.enum(["allow", "block"]);
export type ApprovalRuleDecision = z.infer<typeof ApprovalRuleDecisionSchema>;

const RuleIdSchema = z
  .string()
  .min(1)
  .max(MAX_RULE_ID_LENGTH)
  .regex(/^[A-Za-z0-9_-]+$/);

export const ApprovalRuleSchema = z
  .strictObject({
    id: RuleIdSchema,
    kind: ApprovalRuleKindSchema,
    value: z.string().min(1).max(MAX_RULE_VALUE_LENGTH),
    decision: ApprovalRuleDecisionSchema,
    createdAt: z.number().int().nonnegative(),
  })
  .superRefine((rule, ctx) => {
    if (!validateRuleValue(rule.kind, rule.value)) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message:
          rule.kind === "site"
            ? "Site rules must be exact lowercase hostnames without wildcards or regex."
            : "Tool rules must be exact tool names without wildcards or regex.",
      });
    }
  });
export type ApprovalRule = z.infer<typeof ApprovalRuleSchema>;

export const ApprovalPolicySettingsSchema = z
  .strictObject({
    mode: ApprovalModeSchema,
    allow: z.array(ApprovalRuleSchema).max(MAX_RULES_PER_DECISION),
    block: z.array(ApprovalRuleSchema).max(MAX_RULES_PER_DECISION),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .superRefine((settings, ctx) => {
    const ids = new Set<string>();
    const buckets = [
      ["allow", settings.allow, "allow"],
      ["block", settings.block, "block"],
    ] as const;
    for (const [bucket, rules, expected] of buckets) {
      const matches = new Set<string>();
      rules.forEach((rule, index) => {
        if (rule.decision !== expected) {
          ctx.addIssue({
            code: "custom",
            path: [bucket, index, "decision"],
            message: bucket + " rules must use decision " + expected + ".",
          });
        }
        if (ids.has(rule.id)) {
          ctx.addIssue({
            code: "custom",
            path: [bucket, index, "id"],
            message: "Duplicate rule id.",
          });
        }
        ids.add(rule.id);
        const key = rule.kind + "\u0000" + rule.value;
        if (matches.has(key)) {
          ctx.addIssue({
            code: "custom",
            path: [bucket, index, "value"],
            message: "Duplicate exact rule.",
          });
        }
        matches.add(key);
      });
    }
  });
export type ApprovalPolicySettings = z.infer<typeof ApprovalPolicySettingsSchema>;

export const ApprovalRequestSchema = z.strictObject({
  toolName: z.string().min(1).max(MAX_TOOL_VALUE_LENGTH),
  site: z.string().min(1).max(MAX_SITE_INPUT_LENGTH).nullable().optional(),
});
export type ApprovalRequest = z.infer<typeof ApprovalRequestSchema>;

export const ApprovalPolicyContextSchema = z.strictObject({
  attended: z.boolean(),
  outsideText: z.boolean(),
});
export type ApprovalPolicyContext = z.infer<typeof ApprovalPolicyContextSchema>;

export const ApprovalOutcomeSchema = z.enum(["allow", "ask", "block"]);
export type ApprovalOutcome = z.infer<typeof ApprovalOutcomeSchema>;

export const ApprovalReasonSchema = z.enum([
  "block_rule",
  "allow_rule",
  "outside_text",
  "mode_never",
  "mode_auto",
  "mode_ask",
]);
export type ApprovalReason = z.infer<typeof ApprovalReasonSchema>;

export const ApprovalEvaluationSchema = z.strictObject({
  decision: ApprovalOutcomeSchema,
  reason: ApprovalReasonSchema,
  matchedRuleId: z.string().min(1).max(MAX_RULE_ID_LENGTH).nullable(),
  expiresAt: z.number().int().nonnegative().optional(),
  expired: z.boolean(),
});
export type ApprovalEvaluation = z.infer<typeof ApprovalEvaluationSchema>;

export function createDefaultApprovalSettings(): ApprovalPolicySettings {
  const base = {
    mode: "ask" as const,
    allow: [] as ApprovalRule[],
    block: [] as ApprovalRule[],
  };
  const revision = createHash("sha256")
    .update(JSON.stringify({ version: 1, previous: null, ...base, at: 0 }))
    .digest("hex");
  return {
    mode: base.mode,
    allow: base.allow,
    block: base.block,
    revision,
  };
}

export interface ApprovalPolicyStore {
  read(): Promise<ApprovalPolicySettings>;
  transact<T>(
    update: (current: ApprovalPolicySettings) => {
      settings: ApprovalPolicySettings;
      result: T;
    },
  ): Promise<T>;
}
