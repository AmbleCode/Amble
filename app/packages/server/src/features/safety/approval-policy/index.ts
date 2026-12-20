// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash } from "node:crypto";
import {
  ApprovalModeSchema,
  ApprovalPolicySettingsSchema,
  MAX_RULES_PER_DECISION,
  type ApprovalEvaluation,
  type ApprovalMode,
  type ApprovalPolicyContext,
  type ApprovalPolicySettings,
  type ApprovalPolicyStore,
  type ApprovalRequest,
  type ApprovalRuleDecision,
  type ApprovalRuleKind,
} from "./contracts.js";
import {
  ApprovalPolicyError,
  MAX_RULE_ID_LENGTH,
  evaluateApproval,
  normalizeSite,
  ruleFromDecision,
  validateRuleValue,
} from "./policy.js";

export { createApprovalPolicyStore } from "./store.js";
export {
  ApprovalPolicyError,
  ASK_TTL_MS,
  MAX_RULE_ID_LENGTH,
  MAX_RULE_VALUE_LENGTH,
  MAX_SITE_INPUT_LENGTH,
  MAX_TOOL_VALUE_LENGTH,
  evaluateApproval,
  isApprovalExpired,
  normalizeSite,
  ruleFromDecision,
  validateRuleValue,
} from "./policy.js";
export {
  ApprovalEvaluationSchema,
  ApprovalModeSchema,
  ApprovalOutcomeSchema,
  ApprovalPolicyContextSchema,
  ApprovalPolicySettingsSchema,
  ApprovalReasonSchema,
  ApprovalRequestSchema,
  ApprovalRuleDecisionSchema,
  ApprovalRuleKindSchema,
  ApprovalRuleSchema,
  MAX_POLICY_FILE_BYTES,
  MAX_RULES_PER_DECISION,
  MAX_STORE_PENDING,
  createDefaultApprovalSettings,
} from "./contracts.js";
export type {
  ApprovalEvaluation,
  ApprovalMode,
  ApprovalOutcome,
  ApprovalPolicyContext,
  ApprovalPolicySettings,
  ApprovalPolicyStore,
  ApprovalReason,
  ApprovalRequest,
  ApprovalRule,
  ApprovalRuleDecision,
  ApprovalRuleKind,
} from "./contracts.js";
export type {
  ApprovalPolicyErrorCode,
  EvaluateApprovalInput,
  RuleFromDecisionInput,
} from "./policy.js";

function bumpRevision(
  previous: string,
  base: Omit<ApprovalPolicySettings, "revision">,
  at: number,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        version: 1,
        previous,
        mode: base.mode,
        allow: base.allow,
        block: base.block,
        at,
      }),
    )
    .digest("hex");
}

function checkedSettings(
  previous: string,
  base: Omit<ApprovalPolicySettings, "revision">,
  at: number,
): ApprovalPolicySettings {
  const parsed = ApprovalPolicySettingsSchema.safeParse({
    ...base,
    revision: bumpRevision(previous, base, at),
  });
  if (!parsed.success) {
    throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
  }
  return parsed.data;
}

export interface AddApprovalRuleInput {
  kind: ApprovalRuleKind;
  value: string;
  decision: ApprovalRuleDecision;
}

export interface ApprovalPolicyEvaluationRequest {
  request: ApprovalRequest;
  context: ApprovalPolicyContext;
  askedAt?: number;
}

export interface ApprovalPolicyService {
  read(): Promise<ApprovalPolicySettings>;
  setMode(mode: ApprovalMode): Promise<ApprovalPolicySettings>;
  addRule(input: AddApprovalRuleInput): Promise<ApprovalPolicySettings>;
  removeRule(id: string): Promise<ApprovalPolicySettings>;
  evaluate(input: ApprovalPolicyEvaluationRequest): Promise<ApprovalEvaluation>;
}

export function createApprovalPolicyService(ports: {
  store: ApprovalPolicyStore;
  now?: () => number;
}): ApprovalPolicyService {
  const now = ports.now ?? Date.now;
  return {
    read() {
      return ports.store.read();
    },
    async setMode(mode) {
      const parsedMode = ApprovalModeSchema.safeParse(mode);
      if (!parsedMode.success) {
        throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
      }
      return ports.store.transact((current) => {
        const next = checkedSettings(
          current.revision,
          { mode: parsedMode.data, allow: current.allow, block: current.block },
          now(),
        );
        return { settings: next, result: next };
      });
    },
    async addRule(input) {
      if (input.kind !== "tool" && input.kind !== "site") {
        throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
      }
      if (input.decision !== "allow" && input.decision !== "block") {
        throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
      }
      if (typeof input.value !== "string") {
        throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
      }
      const kind = input.kind;
      const decision = input.decision;
      const value = kind === "site" ? normalizeSite(input.value) : input.value;
      if (value === null || !validateRuleValue(kind, value)) {
        throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
      }
      return ports.store.transact((current) => {
        const bucket = decision === "allow" ? current.allow : current.block;
        if (bucket.some((rule) => rule.kind === kind && rule.value === value)) {
          return { settings: current, result: current };
        }
        if (bucket.length >= MAX_RULES_PER_DECISION) {
          throw new ApprovalPolicyError("APPROVAL_POLICY_LIMIT");
        }
        const timestamp = now();
        const rule = ruleFromDecision({ kind, value, decision, createdAt: timestamp });
        const base =
          decision === "allow"
            ? { mode: current.mode, allow: [...current.allow, rule], block: current.block }
            : { mode: current.mode, allow: current.allow, block: [...current.block, rule] };
        const next = checkedSettings(current.revision, base, timestamp);
        return { settings: next, result: next };
      });
    },
    async removeRule(id) {
      if (
        typeof id !== "string" ||
        id.length === 0 ||
        id.length > MAX_RULE_ID_LENGTH ||
        !/^[A-Za-z0-9_-]+$/.test(id)
      ) {
        throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
      }
      return ports.store.transact((current) => {
        const present =
          current.allow.some((rule) => rule.id === id) ||
          current.block.some((rule) => rule.id === id);
        if (!present) return { settings: current, result: current };
        const next = checkedSettings(
          current.revision,
          {
            mode: current.mode,
            allow: current.allow.filter((rule) => rule.id !== id),
            block: current.block.filter((rule) => rule.id !== id),
          },
          now(),
        );
        return { settings: next, result: next };
      });
    },
    async evaluate(input) {
      const settings = await ports.store.read();
      return evaluateApproval({
        settings,
        request: input.request,
        context: input.context,
        now: now(),
        askedAt: input.askedAt,
      });
    },
  };
}
