import { z } from "zod";

/**
 * The owner's per-tool approval rules (ADR-0452). The host reads and writes
 * `tool-approval-rules.json` in its Amble home; the client sends one rule at a time and never
 * sees host paths. Based on Hermes Agent `approvals.tools` (MIT, Nous Research).
 *
 * A rule is a tool name or glob, optionally narrowed to one argument: `send_email(to=*@a.example)`.
 * The strictest matching rule decides: deny, then ask, then allow.
 */
export const ToolApprovalVerbSchema = z.enum(["allow", "ask", "deny"]);

export const TOOL_APPROVAL_RULE_MAX = 500;
const RuleTextSchema = z.string().trim().min(1).max(TOOL_APPROVAL_RULE_MAX);

export const ToolApprovalRuleEntrySchema = z
  .object({ rule: RuleTextSchema, verb: ToolApprovalVerbSchema })
  .strict();

export const ToolApprovalFileStateSchema = z.enum(["missing", "ok", "unreadable"]);

/** A prompt that ended unanswered and can still be turned into a rule for next time. */
export const ExpiredApprovalSchema = z
  .object({
    agentId: z.string().min(1).max(256),
    requestId: z.string().min(1).max(256),
    tool: z.string().max(300),
    /** The call as the card showed it: redacted and cut. */
    invocation: z.string().max(800),
    /** The allow rule saving would write. */
    proposal: RuleTextSchema,
    expiredAt: z.number().int().nonnegative(),
  })
  .strict();

export const ToolApprovalRulesSnapshotSchema = z
  .object({
    fileState: ToolApprovalFileStateSchema,
    rules: z.array(ToolApprovalRuleEntrySchema).max(1000),
    expired: z.array(ExpiredApprovalSchema).max(256),
  })
  .strict();

export const ToolApprovalTestResultSchema = z
  .object({
    tool: z.string().max(300),
    invocation: z.string().max(800),
    verdict: ToolApprovalVerbSchema,
    decidingRules: z.array(z.string()).max(1000),
    matched: z.array(ToolApprovalRuleEntrySchema).max(1000),
    detail: z.string().max(500),
  })
  .strict();

export const ToolApprovalSaveStatusSchema = z.enum([
  "saved",
  "already_covered",
  "unknown",
  "not_allowed",
  "not_saved",
]);

export const ToolApprovalRulesOperationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list") }).strict(),
  z.object({ op: z.literal("put"), rule: RuleTextSchema, verb: ToolApprovalVerbSchema }).strict(),
  z.object({ op: z.literal("remove"), rule: RuleTextSchema }).strict(),
  z
    .object({
      op: z.literal("test"),
      tool: z.string().trim().min(1).max(300),
      args: z.record(z.string(), z.unknown()).optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("save_expired"),
      agentId: z.string().min(1).max(256),
      expiredRequestId: z.string().min(1).max(256),
    })
    .strict(),
]);

export const ToolApprovalRulesRequestSchema = z
  .object({
    type: z.literal("approval.rules.request"),
    requestId: z.string().min(1).max(256),
    operation: ToolApprovalRulesOperationSchema,
  })
  .strict();

export const ToolApprovalRulesResultSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list"), snapshot: ToolApprovalRulesSnapshotSchema }).strict(),
  z.object({ op: z.literal("put"), snapshot: ToolApprovalRulesSnapshotSchema }).strict(),
  z.object({ op: z.literal("remove"), snapshot: ToolApprovalRulesSnapshotSchema }).strict(),
  z.object({ op: z.literal("test"), result: ToolApprovalTestResultSchema }).strict(),
  z
    .object({
      op: z.literal("save_expired"),
      status: ToolApprovalSaveStatusSchema,
      rule: RuleTextSchema.optional(),
      snapshot: ToolApprovalRulesSnapshotSchema,
    })
    .strict(),
]);

export const ToolApprovalRulesResponseSchema = z
  .object({
    type: z.literal("approval.rules.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(256),
        result: ToolApprovalRulesResultSchema,
      })
      .strict(),
  })
  .strict();

export type ToolApprovalVerb = z.infer<typeof ToolApprovalVerbSchema>;
export type ToolApprovalRuleEntry = z.infer<typeof ToolApprovalRuleEntrySchema>;
export type ExpiredApproval = z.infer<typeof ExpiredApprovalSchema>;
export type ToolApprovalRulesSnapshot = z.infer<typeof ToolApprovalRulesSnapshotSchema>;
export type ToolApprovalTestResult = z.infer<typeof ToolApprovalTestResultSchema>;
export type ToolApprovalSaveStatus = z.infer<typeof ToolApprovalSaveStatusSchema>;
export type ToolApprovalRulesOperation = z.infer<typeof ToolApprovalRulesOperationSchema>;
export type ToolApprovalRulesRequest = z.infer<typeof ToolApprovalRulesRequestSchema>;
export type ToolApprovalRulesResult = z.infer<typeof ToolApprovalRulesResultSchema>;
export type ToolApprovalRulesResponse = z.infer<typeof ToolApprovalRulesResponseSchema>;
