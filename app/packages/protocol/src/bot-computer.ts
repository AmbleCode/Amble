import { z } from "zod";
import {
  BrowserAutomationBrowserIdSchema,
  BrowserAutomationConsoleLogEntrySchema,
  BrowserAutomationNetworkLogEntrySchema,
  BrowserAutomationResultSchema,
} from "./browser-automation/rpc-schemas.js";

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
export const BotComputerTargetSchema = z.strictObject({
  serverId: Id,
  agentId: Id,
  dotId: Id,
  workspaceId: z.string().min(1).max(4096),
});
export type BotComputerTarget = z.infer<typeof BotComputerTargetSchema>;
export const BotComputerGrantSchema = BotComputerTargetSchema.extend({
  browserId: BrowserAutomationBrowserIdSchema,
  revision: z.number().int().positive(),
  bindingRevision: z.number().int().positive(),
  enabled: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
});
export type BotComputerGrant = z.infer<typeof BotComputerGrantSchema>;
export const BOT_COMPUTER_ACTIONS = [
  "navigate",
  "read",
  "snapshot",
  "screenshot",
  "click",
  "type",
  "key",
  "scroll",
  "files_read",
  "files_write",
  "files_list",
  "shell",
  "grant",
  "revoke",
] as const;
export const BotComputerJournalEntrySchema = BotComputerTargetSchema.extend({
  id: Id,
  action: z.enum(BOT_COMPUTER_ACTIONS),
  actor: z.enum(["owner", "agent"]),
  status: z.enum(["working", "succeeded", "failed", "interrupted"]),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
});
export type BotComputerJournalEntry = z.infer<typeof BotComputerJournalEntrySchema>;
const receipt = z.string().uuid();
const ref = z
  .string()
  .regex(/^@e\d+$/)
  .max(100);
export const BotComputerActionSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("navigate"),
    url: z
      .string()
      .url()
      .max(2048)
      .refine((url) => {
        const value = new URL(url);
        return ["http:", "https:"].includes(value.protocol) && !value.username && !value.password;
      }),
  }),
  z.strictObject({ action: z.literal("read") }),
  z.strictObject({ action: z.literal("snapshot") }),
  z.strictObject({ action: z.literal("screenshot") }),
  // The page's console and network requests, with secrets removed by the host. Journaled as "read".
  z.strictObject({
    action: z.literal("logs"),
    maxEntries: z.number().int().positive().max(200).optional(),
  }),
  z.strictObject({ action: z.literal("click"), snapshotId: receipt, ref }),
  z.strictObject({
    action: z.literal("type"),
    snapshotId: receipt,
    ref,
    text: z.string().max(16000),
  }),
  z.strictObject({
    action: z.literal("key"),
    snapshotId: receipt,
    key: z.string().min(1).max(100),
  }),
  z.strictObject({
    action: z.literal("scroll"),
    snapshotId: receipt,
    deltaY: z.number().finite().min(-10000).max(10000),
  }),
]);
export type BotComputerAction = z.infer<typeof BotComputerActionSchema>;
export const BotComputerActionResultSchema = z.strictObject({
  type: z.literal("bot_computer_action"),
  entry: BotComputerJournalEntrySchema,
  result: BrowserAutomationResultSchema,
  snapshotId: receipt.optional(),
});
export type BotComputerActionResult = z.infer<typeof BotComputerActionResultSchema>;
export const BotComputerRequestSchema = z.discriminatedUnion("action", [
  BotComputerTargetSchema.extend({ action: z.literal("status") }),
  BotComputerTargetSchema.extend({
    action: z.literal("grant"),
    browserId: BrowserAutomationBrowserIdSchema,
    expectedRevision: z.number().int().nonnegative(),
  }),
  BotComputerTargetSchema.extend({
    action: z.literal("revoke"),
    expectedRevision: z.number().int().positive(),
  }),
  // COMPAT(botHostBrowser): additive; sent only to hosts advertising features.botHostBrowser.
  // Reports whether this host can run a daemon-owned headless browser (a real launch probe).
  BotComputerTargetSchema.extend({ action: z.literal("host_browser_status") }),
  // Opens a headless tab for this exact workspace and grants it, as one explicit owner action.
  BotComputerTargetSchema.extend({
    action: z.literal("grant_host_browser"),
    expectedRevision: z.number().int().nonnegative(),
  }),
]);
export type BotComputerRequest = z.infer<typeof BotComputerRequestSchema>;
export const BotComputerStatusSchema = z.strictObject({
  target: BotComputerTargetSchema,
  grant: BotComputerGrantSchema.nullable(),
  journal: z.array(BotComputerJournalEntrySchema).max(200),
  browserToolsEnabled: z.boolean(),
});
export type BotComputerStatus = z.infer<typeof BotComputerStatusSchema>;
export const BotComputerHostBrowserStatusSchema = z.strictObject({
  type: z.literal("bot_computer_host_browser"),
  target: BotComputerTargetSchema,
  available: z.boolean(),
  code: z.string().max(80).nullable(),
});
export type BotComputerHostBrowserStatus = z.infer<typeof BotComputerHostBrowserStatusSchema>;
/**
 * COMPAT(botComputerPolicy, ADR-0173): the Owner's computer rules for one Bot, carried by the same
 * `bot.computer.request` as the grant. Only a client that sends these actions receives the policy result,
 * so older clients never see it; an older host answers with its own "unknown request" failure.
 * The fields are exactly what the host's engine has (`effect`, `kinds`, `pattern`, `defaultEffect`,
 * `preview`); a pattern's grammar is checked by the host, never trusted from here.
 */
export const BOT_COMPUTER_POLICY_KINDS = [
  "navigate",
  "interact",
  "download",
  "upload",
  "command",
  "file",
] as const;
export const BotComputerPolicyRuleSchema = z.strictObject({
  effect: z.enum(["allow", "deny"]),
  kinds: z.array(z.enum(BOT_COMPUTER_POLICY_KINDS)).min(1).max(BOT_COMPUTER_POLICY_KINDS.length),
  pattern: z.string().max(300),
});
export const BotComputerPolicyInputSchema = z.strictObject({
  rules: z.array(BotComputerPolicyRuleSchema).max(64),
  defaultEffect: z.enum(["allow", "deny"]).optional(),
  preview: z.boolean().optional(),
});
export const BotComputerPolicySchema = BotComputerPolicyInputSchema.extend({
  revision: z.number().int().nonnegative(),
});
/**
 * COMPAT(botApprovalStanding, ADR-0160): an Owner's saved "Always allow here" answer for one Bot
 * computer action. Optional on `policy_read`: a host without the store sends none, and a client
 * that does not know the field ignores it.
 */
export const BotComputerStandingEntrySchema = z.strictObject({
  id: z.string().min(1).max(120),
  /** The page host the answer names; empty for a hostless action. */
  host: z.string().max(300),
  /** The browser verb (`click`, `type`, `navigate`, `key`). */
  verb: z.string().min(1).max(40),
  kind: z.enum(["delete", "send", "post"]),
  createdAt: z.number().int().nonnegative(),
  lastUsedAt: z.number().int().nonnegative().optional(),
});
export type BotComputerStandingEntry = z.infer<typeof BotComputerStandingEntrySchema>;
/** COMPAT(botComputerWhatIf): one described action answered control by control. Additive. */
export const BotComputerWhatIfControlSchema = z.enum([
  "never_allowed",
  "sign_in",
  "rules",
  "always_ask",
  "ask_first",
]);
export type BotComputerWhatIfControl = z.infer<typeof BotComputerWhatIfControlSchema>;
export const BotComputerWhatIfStepSchema = z.strictObject({
  control: BotComputerWhatIfControlSchema,
  result: z.enum(["passes", "asks", "stops", "not_reached"]),
  ruleIndex: z.number().int().nonnegative().optional(),
});
export type BotComputerWhatIfStep = z.infer<typeof BotComputerWhatIfStepSchema>;
export const BotComputerWhatIfSchema = z.strictObject({
  verdict: z.enum(["runs", "asks", "blocked", "owner_does_it", "never"]),
  /** The business kind the host read from the step and the label. */
  kind: z.string().min(1).max(40),
  steps: z.array(BotComputerWhatIfStepSchema).max(8),
});
export type BotComputerWhatIf = z.infer<typeof BotComputerWhatIfSchema>;
export const BotComputerPolicyRequestSchema = z.discriminatedUnion("action", [
  BotComputerTargetSchema.extend({ action: z.literal("policy_read") }),
  BotComputerTargetSchema.extend({
    action: z.literal("policy_write"),
    expectedRevision: z.number().int().nonnegative(),
    policy: BotComputerPolicyInputSchema,
  }),
  // "Would this be allowed": the host's own evaluator, nothing opened. Unsaved edits may be named.
  BotComputerTargetSchema.extend({
    action: z.literal("policy_check"),
    kind: z.enum(BOT_COMPUTER_POLICY_KINDS),
    url: z.string().min(1).max(2048),
    policy: BotComputerPolicyInputSchema.optional(),
  }),
  // COMPAT(botComputerWhatIf): an older host refuses the action and the client says so.
  BotComputerTargetSchema.extend({
    action: z.literal("policy_what_if"),
    step: z.enum(["navigate", "click", "type"]),
    url: z.string().min(1).max(2048),
    label: z.string().max(200).optional(),
    policy: BotComputerPolicyInputSchema.optional(),
  }),
  // COMPAT(botApprovalStanding, ADR-0160): remove one saved answer. Additive.
  BotComputerTargetSchema.extend({
    action: z.literal("policy_revoke_standing"),
    standingId: z.string().min(1).max(120),
  }),
]);
export type BotComputerPolicyRequest = z.infer<typeof BotComputerPolicyRequestSchema>;
export type BotComputerPolicyInput = z.infer<typeof BotComputerPolicyInputSchema>;
export type BotComputerPolicy = z.infer<typeof BotComputerPolicySchema>;
export const isBotComputerPolicyRequest = (request: {
  action: string;
}): request is BotComputerPolicyRequest =>
  // Tolerates a malformed message: the session rejects it later, before any service is reached.
  request?.action === "policy_read" ||
  request?.action === "policy_write" ||
  request?.action === "policy_check" ||
  request?.action === "policy_what_if" ||
  request?.action === "policy_revoke_standing";
export interface BotComputerPolicyResult {
  type: "bot_computer_policy";
  target: z.infer<typeof BotComputerTargetSchema>;
  outcome: "read" | "saved" | "awaiting_owner_approval" | "conflict" | "check" | "what_if";
  /** Present only for `what_if`, which only the client that asked receives. */
  whatIf?: BotComputerWhatIf;
  /** The Bot's current saved rules; null when it has none. Present for read, saved and conflict. */
  policy?: BotComputerPolicy | null;
  /** COMPAT(botApprovalStanding, ADR-0160): the Owner's saved answers, on read. */
  standing?: BotComputerStandingEntry[];
  /** The saved revision a conflicting write lost to. */
  revision?: number;
  approvalId?: string;
  expiresAt?: number;
  decision?: {
    effect: "allow" | "deny";
    reason: "rule" | "default" | "unparseable_url";
    ruleIndex: number | null;
  };
}
// Declared, not inferred: the session message union outgrows what the compiler can serialize (TS7056).
export const BotComputerPolicyResultSchema: z.ZodType<
  BotComputerPolicyResult,
  BotComputerPolicyResult
> = z.strictObject({
  type: z.literal("bot_computer_policy"),
  target: BotComputerTargetSchema,
  outcome: z.enum(["read", "saved", "awaiting_owner_approval", "conflict", "check", "what_if"]),
  whatIf: BotComputerWhatIfSchema.optional(),
  policy: BotComputerPolicySchema.nullable().optional(),
  standing: z.array(BotComputerStandingEntrySchema).max(192).optional(),
  revision: z.number().int().nonnegative().optional(),
  approvalId: z.string().min(1).max(200).optional(),
  expiresAt: z.number().int().nonnegative().optional(),
  decision: z
    .strictObject({
      effect: z.enum(["allow", "deny"]),
      reason: z.enum(["rule", "default", "unparseable_url"]),
      ruleIndex: z.number().int().nonnegative().nullable(),
    })
    .optional(),
});
/**
 * COMPAT(botComputerAutoReview, ADR-0185 → ADR-0160 Part B): the Owner's auto-review setting on the same
 * `bot.computer.request`. Additive and optional: only a client that sends these actions receives the result, so
 * older clients never see it; an older host answers with its own "Invalid message" failure and the client hides the
 * control.
 *
 * Default is manual: no setting file means no reviewer. The reviewer's smart approvals include
 * MIT-licensed portions, Copyright (c) 2025 Nous Research: APPROVE,
 * DENY or ESCALATE, one word, with any error, timeout or unclear answer escalating to the Owner's card.
 * The old per-Bot limit fields and the old result shape stay only so a previous-release client can still send its
 * request and receive a shape it can parse. A legacy client is told `signedOff: false` and sees nothing: it cannot
 * configure the new reviewer, and Amble does not let a control that cannot work appear to work.
 */
export const AUTOREVIEW_GUIDANCE_MAX = 2000;
export const AUTOREVIEW_REPLAY_MAX = 50;
export const AUTOREVIEW_REPLAY_DEFAULT = 25;
/** The sentence the Owner must send when enabling. Recorded, not verified as a signature. */
export const AUTOREVIEW_ACK =
  "I understand that a model I chose may allow ordinary Bot actions without asking me, that it may deny a dangerous action, that every automatic decision is recorded, and that any error, timeout or unclear answer asks me instead.";
/** Legacy ceiling, retained only for parsing a previous-release request. The host ignores these values. */
export const AUTOREVIEW_LIMIT_PER_HOUR_MAX = 20;
export const AUTOREVIEW_LIMIT_PER_DAY_MAX = 200;

const BotComputerAutoReviewTarget = BotComputerTargetSchema;
/**
 * COMPAT(botComputerAutoReviewTargets): added in 0.2.11. What the Owner's second model reviews.
 * Separate actions and result, so older clients and hosts keep their exact shapes.
 */
export const BotAutoReviewTargetsSchema = z.object({
  /** Bot actions that would ask (the original auto-review). */
  actions: z.boolean(),
  /** Nudges, against "don't tell me" rules and muted topics. */
  nudges: z.boolean(),
  /** Background-look replies, the same check. */
  looks: z.boolean(),
  /** Also check the message's facts against what the Bot read. */
  sources: z.boolean(),
});
export type BotAutoReviewTargets = z.infer<typeof BotAutoReviewTargetsSchema>;
export const BotComputerAutoReviewTargetsResultSchema = z.object({
  type: z.literal("bot_computer_autoreview_targets"),
  target: BotComputerTargetSchema.strip(),
  targets: BotAutoReviewTargetsSchema,
});
export type BotComputerAutoReviewTargetsResult = z.infer<
  typeof BotComputerAutoReviewTargetsResultSchema
>;
export const BotComputerAutoReviewRequestSchema = z.discriminatedUnion("action", [
  BotComputerAutoReviewTarget.extend({ action: z.literal("autoreview_read") }),
  BotComputerAutoReviewTarget.extend({
    action: z.literal("autoreview_enable"),
    /** New clients: the existing provider list selection, guidance and the acknowledgement. */
    provider: z.string().min(1).max(200).optional(),
    model: z.string().min(1).max(500).optional(),
    guidance: z.string().max(AUTOREVIEW_GUIDANCE_MAX).optional(),
    acknowledgement: z.string().max(500).optional(),
    /** COMPAT(botComputerAutoReview): previous-release fields. Ignored by this host. */
    maxPerHour: z.number().int().min(1).max(AUTOREVIEW_LIMIT_PER_HOUR_MAX).optional(),
    maxPerDay: z.number().int().min(1).max(AUTOREVIEW_LIMIT_PER_DAY_MAX).optional(),
  }),
  BotComputerAutoReviewTarget.extend({ action: z.literal("autoreview_targets_read") }).strip(),
  BotComputerAutoReviewTarget.extend({
    action: z.literal("autoreview_targets_save"),
    targets: BotAutoReviewTargetsSchema,
  }).strip(),
  BotComputerAutoReviewTarget.extend({ action: z.literal("autoreview_disable") }),
  // The kill switch: turns auto-review off for every Bot on this computer at once.
  BotComputerAutoReviewTarget.extend({ action: z.literal("autoreview_kill") }),
  BotComputerAutoReviewTarget.extend({
    action: z.literal("autoreview_guidance_check"),
    text: z.string().max(AUTOREVIEW_GUIDANCE_MAX),
  }),
  BotComputerAutoReviewTarget.extend({
    action: z.literal("autoreview_guidance_save"),
    text: z.string().max(AUTOREVIEW_GUIDANCE_MAX),
  }),
  BotComputerAutoReviewTarget.extend({
    action: z.literal("autoreview_replay"),
    limit: z.number().int().min(1).max(AUTOREVIEW_REPLAY_MAX).optional(),
  }),
]);
export type BotComputerAutoReviewRequest = z.infer<typeof BotComputerAutoReviewRequestSchema>;
export const isBotComputerAutoReviewRequest = (request: {
  action: string;
}): request is BotComputerAutoReviewRequest =>
  request?.action === "autoreview_read" ||
  request?.action === "autoreview_enable" ||
  request?.action === "autoreview_disable" ||
  request?.action === "autoreview_kill" ||
  request?.action === "autoreview_guidance_check" ||
  request?.action === "autoreview_guidance_save" ||
  request?.action === "autoreview_replay" ||
  request?.action === "autoreview_targets_read" ||
  request?.action === "autoreview_targets_save";
const AutoReviewSettingSchema = z.strictObject({
  provider: z.string().min(1).max(200),
  model: z.string().min(1).max(500),
  guidanceRevision: z.number().int().nonnegative(),
  enabledAt: z.number().int().nonnegative(),
});
const AutoReviewGuidanceSchema = z.strictObject({
  text: z.string().max(AUTOREVIEW_GUIDANCE_MAX),
  revision: z.number().int().nonnegative(),
});
const AutoReviewReadingSchema = z.strictObject({
  ok: z.boolean(),
  summary: z.string().max(240),
  explanation: z.string().max(1000),
  error: z.string().max(1000).nullable(),
});
const AutoReviewReplayRowSchema = z.strictObject({
  at: z.number().int().nonnegative(),
  surface: z.enum(["connection", "computer"]),
  kind: z.string().max(80),
  summary: z.string().max(1000),
  ownerAnswer: z.enum(["allow", "deny"]),
  would: z.enum(["approve", "deny", "escalate"]),
  reason: z.string().max(500),
});
export const BotComputerAutoReviewResultSchema = z.strictObject({
  type: z.literal("bot_computer_autoreview"),
  target: BotComputerTargetSchema,
  outcome: z.enum([
    "read",
    "enabled",
    "disabled",
    "killed",
    "guidance_checked",
    "guidance_saved",
    "replayed",
  ]),
  /** Manual means no reviewer; every action asks. Smart means the Owner turned the reviewer on. */
  mode: z.enum(["manual", "smart"]),
  enabled: z.boolean(),
  setting: AutoReviewSettingSchema.nullable(),
  models: z
    .array(
      z.strictObject({
        provider: z.string().max(200),
        model: z.string().max(500),
        label: z.string().max(500),
      }),
    )
    .max(2000),
  guidance: AutoReviewGuidanceSchema.nullable(),
  reading: AutoReviewReadingSchema.nullable(),
  replay: z
    .strictObject({
      sample: z.number().int().nonnegative(),
      reviewed: z.number().int().nonnegative(),
      agreed: z.number().int().nonnegative(),
      letThroughDenied: z.number().int().nonnegative(),
      askedAllowed: z.number().int().nonnegative(),
      deniedAllowed: z.number().int().nonnegative(),
      unreviewed: z.number().int().nonnegative(),
      rows: z.array(AutoReviewReplayRowSchema).max(AUTOREVIEW_REPLAY_MAX),
    })
    .nullable(),
  /** From the verified chain. chainOk false means auto-review cannot act, and asks you every time. */
  chainOk: z.boolean(),
  recent: z
    .array(
      z.strictObject({
        at: z.number().int().nonnegative(),
        event: z.enum([
          "allow",
          "deny",
          "ask",
          "error",
          "enabled",
          "disabled",
          "killed",
          "guidance",
        ]),
        kind: z.string().max(80).nullable(),
        digest: z.string().max(64).nullable(),
        reason: z.string().max(500).nullable(),
        ownerAnswer: z.enum(["allow", "deny"]).nullable(),
      }),
    )
    .max(20),
});
export type BotComputerAutoReviewResult = z.infer<typeof BotComputerAutoReviewResultSchema>;
/** Exactly the shape a previous-release client parses. Sent only to a previous-release enable request. */
export const BotComputerLegacyAutoReviewResultSchema = z.strictObject({
  type: z.literal("bot_computer_autoreview"),
  target: BotComputerTargetSchema,
  outcome: z.enum(["read", "enabled", "disabled", "killed"]),
  signedOff: z.boolean(),
  setting: z
    .strictObject({
      maxPerHour: z.number().int().min(1).max(AUTOREVIEW_LIMIT_PER_HOUR_MAX),
      maxPerDay: z.number().int().min(1).max(AUTOREVIEW_LIMIT_PER_DAY_MAX),
      enabledAt: z.number().int().nonnegative(),
    })
    .nullable(),
  shadow: z
    .strictObject({
      chainOk: z.boolean(),
      observed: z.number().int().nonnegative(),
      days: z.number().int().nonnegative(),
      needDays: z.number().int().positive(),
      needActions: z.number().int().positive(),
      complete: z.boolean(),
    })
    .nullable(),
  used: z
    .strictObject({ hour: z.number().int().nonnegative(), day: z.number().int().nonnegative() })
    .nullable(),
  recent: z
    .array(
      z.strictObject({
        at: z.number().int().nonnegative(),
        event: z.enum(["allow", "enabled", "disabled", "killed"]),
        kind: z.enum(BOT_COMPUTER_POLICY_KINDS).nullable(),
        digest: z.string().max(64).nullable(),
      }),
    )
    .max(20),
});
export type BotComputerLegacyAutoReviewResult = z.infer<
  typeof BotComputerLegacyAutoReviewResultSchema
>;
/**
 * COMPAT(botComputerErase): added in 0.2.9. The owner erases what one Bot's computer holds. The Bot is
 * named by id only; the host works out its folder. Sent only to a host advertising
 * `features.botComputerErase`, so an older host never receives it and an older client, which never
 * sends it, never receives the result.
 */
export const BotComputerEraseRequestSchema = z.strictObject({
  action: z.literal("erase"),
  serverId: Id,
  dotId: Id,
});
export type BotComputerEraseRequest = z.infer<typeof BotComputerEraseRequestSchema>;
export const BotComputerEraseResultSchema = z.object({
  type: z.literal("bot_computer_erased"),
  serverId: Id,
  dotId: Id,
  removed: z.number().int().nonnegative(),
  /** Entries the system would not remove, such as a file another program holds open. */
  remaining: z.number().int().nonnegative(),
});
export type BotComputerEraseResult = z.infer<typeof BotComputerEraseResultSchema>;
export const isBotComputerEraseRequest = (request: {
  action: string;
}): request is BotComputerEraseRequest => request?.action === "erase";

/**
 * COMPAT(botComputerBrowserLog): added in 0.2.10. The owner reads the console and network log of one
 * Bot's granted tab. Sent only to a host advertising `features.botComputerBrowserLog`.
 */
export const BotComputerBrowserLogRequestSchema = BotComputerTargetSchema.extend({
  action: z.literal("browser_log"),
});
export type BotComputerBrowserLogRequest = z.infer<typeof BotComputerBrowserLogRequestSchema>;
export const BotComputerBrowserLogSchema = z.object({
  type: z.literal("bot_computer_browser_log"),
  target: BotComputerTargetSchema,
  console: z.array(BrowserAutomationConsoleLogEntrySchema).max(200),
  network: z.array(BrowserAutomationNetworkLogEntrySchema).max(200),
});
export type BotComputerBrowserLog = z.infer<typeof BotComputerBrowserLogSchema>;
export const isBotComputerBrowserLogRequest = (request: {
  action: string;
}): request is BotComputerBrowserLogRequest => request?.action === "browser_log";

/**
 * COMPAT(botComputerSignIns): added in 0.2.10. The owner lists the sites the Bot's browser is signed
 * in to and signs out of one. Sent only to a host advertising `features.botComputerSignIns`.
 */
export const BotComputerSignInsRequestSchema = z.discriminatedUnion("action", [
  BotComputerTargetSchema.extend({ action: z.literal("sign_ins") }),
  BotComputerTargetSchema.extend({
    action: z.literal("sign_out"),
    site: z.string().min(1).max(253),
  }),
]);
export type BotComputerSignInsRequest = z.infer<typeof BotComputerSignInsRequestSchema>;
export const BotComputerSignInsSchema = z.object({
  type: z.literal("bot_computer_sign_ins"),
  target: BotComputerTargetSchema,
  sites: z.array(z.string().max(253)).max(500),
});
export type BotComputerSignIns = z.infer<typeof BotComputerSignInsSchema>;
export const isBotComputerSignInsRequest = (request: {
  action: string;
}): request is BotComputerSignInsRequest =>
  request?.action === "sign_ins" || request?.action === "sign_out";

export const BotComputerCallRequestSchema = z.strictObject({
  type: z.literal("bot.computer.request"),
  requestId: Id,
  request: z.union([
    BotComputerRequestSchema,
    BotComputerPolicyRequestSchema,
    BotComputerAutoReviewRequestSchema,
    BotComputerEraseRequestSchema,
    BotComputerBrowserLogRequestSchema,
    BotComputerSignInsRequestSchema,
  ]),
});
export const BotComputerCallResponseSchema = z.strictObject({
  type: z.literal("bot.computer.response"),
  payload: z.strictObject({
    requestId: Id,
    result: z
      .union([
        BotComputerStatusSchema,
        BotComputerHostBrowserStatusSchema,
        BotComputerPolicyResultSchema,
        BotComputerAutoReviewResultSchema,
        BotComputerLegacyAutoReviewResultSchema,
        BotComputerAutoReviewTargetsResultSchema,
        BotComputerEraseResultSchema,
        BotComputerBrowserLogSchema,
        BotComputerSignInsSchema,
      ])
      .nullable(),
    error: z.string().max(160).nullable(),
  }),
});
