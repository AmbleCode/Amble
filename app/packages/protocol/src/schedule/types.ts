// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
import { AgentProviderSchema } from "../provider-manifest.js";
import { PromptTaskModeSchema, type PromptTaskMode } from "../task-mode.js";

export const ScheduleStatusSchema = z.enum(["active", "paused", "completed"]);
export type ScheduleStatus = z.infer<typeof ScheduleStatusSchema>;

export const ScheduleCadenceSchema = z.discriminatedUnion("type", [
  // Negotiated separately from recurring schedules; older peers never receive it.
  z.object({
    type: z.literal("at"),
    at: z.iso.datetime({ offset: true }).refine((value) => Number.isFinite(Date.parse(value))),
  }),
  /**
   * One run when the named connection's usage window ends. The anchor is the window end last
   * known when it was set; the host reconciles it with the live window on every tick, following a
   * materially later end (a rollover) and an earlier revision. Negotiated by `scheduleAtReset`.
   */
  z.object({
    type: z.literal("atReset"),
    connectionId: z.string().trim().min(1),
    anchorResetsAt: z.iso
      .datetime({ offset: true })
      .refine((value) => Number.isFinite(Date.parse(value))),
  }),
  z.object({
    type: z.literal("every"),
    everyMs: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("cron"),
    expression: z.string().trim().min(1),
    timezone: z.string().trim().min(1).optional(),
  }),
]);
export type ScheduleCadence = z.infer<typeof ScheduleCadenceSchema>;

export const ScheduleTargetSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("agent"),
    agentId: z.guid(),
  }),
  z.object({
    type: z.literal("new-agent"),
    config: z.object({
      provider: AgentProviderSchema,
      cwd: z.string().trim().min(1),
      modeId: z.string().trim().min(1).optional(),
      /**
       * Set when an agent created or last edited the schedule: the least restrictive permission tier
       * (1 acts freely ... 4 plan) its runs may use. Absent means created by the owner.
       */
      modeCeiling: z.number().int().min(1).max(4).optional(),
      model: z.string().trim().min(1).optional(),
      thinkingOptionId: z.string().trim().min(1).optional(),
      archiveOnFinish: z.boolean().optional(),
      isolation: z.enum(["local", "worktree"]).optional(),
      title: z.string().trim().min(1).nullable().optional(),
      providerOptions: z.record(z.string(), z.json()).optional(),
      // COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01. Folded into providerOptions.
      featureValues: z.record(z.string(), z.unknown()).optional(),
      systemPrompt: z.string().optional(),
      mcpServers: z.record(z.string(), z.unknown()).optional(),
    }),
  }),
]);
export type ScheduleTarget = z.infer<typeof ScheduleTargetSchema>;
type NewAgentScheduleConfig = Extract<ScheduleTarget, { type: "new-agent" }>["config"];

/**
 * Where one scheduled Bot run happens. Absent means this computer.
 *
 * COMPAT(botRunTarget): added 2026-11-25, remove after 2027-11-25 and once the
 * supported peer floor advertises `bot_run_target_v1`. Older peers store and
 * return schedules without it; a missing value is local.
 */
export const ScheduleRunOnSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("local") }),
  z.object({ type: z.literal("cloud") }),
]);
export type ScheduleRunOn = z.infer<typeof ScheduleRunOnSchema>;

export const ScheduleRunPushOutcomeKindSchema = z.enum([
  "delivered",
  "muted",
  "failed",
  "uncertain",
  "pending",
]);
export type ScheduleRunPushOutcomeKind = z.infer<typeof ScheduleRunPushOutcomeKindSchema>;

export const ScheduleRunPushOutcomeSchema = z.object({
  outcome: ScheduleRunPushOutcomeKindSchema,
  /** A short reason word or diagnostic, never message text or a device token. */
  reason: z.string().trim().min(1).max(128).optional(),
  at: z.iso.datetime({ offset: true }).optional(),
});
export type ScheduleRunPushOutcome = z.infer<typeof ScheduleRunPushOutcomeSchema>;

export const ScheduleRunSchema = z.object({
  id: z.string(),
  scheduledFor: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  status: z.enum(["running", "succeeded", "failed"]),
  agentId: z.guid().nullable(),
  workspaceId: z.string().nullable().optional(),
  output: z.string().nullable(),
  error: z.string().nullable(),
  // COMPAT(scheduleContextFrom): false only when the run is known to have read nothing from
  // outside this computer's files. Absent is treated as outside content.
  outsideContent: z.boolean().optional(),
  // COMPAT(schedulePushOutcome): what this run's push notification came to. Absent on older
  // hosts and for runs whose push was never observed.
  pushOutcome: ScheduleRunPushOutcomeSchema.optional(),
  // COMPAT(scheduleChatNotice): added in Amble 0.2.10. Whether the finished run's notice is in the
  // destination chat; "missed" can be resent with schedule/resend_notice. Older hosts omit it.
  chatNotice: z.enum(["sent", "missed"]).optional(),
});
export type ScheduleRun = z.infer<typeof ScheduleRunSchema>;

export const StoredScheduleSchema = z.object({
  /** Optional routing sender restriction exposed on schedule details and omitted from summaries. */
  routingEntryBlocked: z.boolean().optional(),
  id: z.string(),
  name: z.string().nullable(),
  prompt: z.string().min(1),
  taskMode: PromptTaskModeSchema.optional(),
  cadence: ScheduleCadenceSchema,
  target: ScheduleTargetSchema,
  /** COMPAT(botRunTarget): optional; absent is this computer. */
  runOn: ScheduleRunOnSchema.optional(),
  // COMPAT(scheduleContextFrom): added in Amble 0.2.7, remove gate once the host floor includes
  // it. The id of the schedule whose last result is added to this one's prompt at each run.
  contextFrom: z.string().optional(),
  // COMPAT(botMorningBrief): added in 0.2.8. Only on a morning brief: also copy check-in text that
  // may come from mail or the web. Set by the person in Bot settings; agent tools cannot set it.
  briefOutsideText: z.boolean().optional(),
  // COMPAT(botChiefOfStaff): added in 0.2.8. Only on a morning brief: conversations of the Bots the
  // Chief of Staff does not cover. Absent covers every Bot. Set by the person, not by agent tools.
  briefLeftOut: z.array(z.string().max(128)).max(200).optional(),
  status: ScheduleStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  nextRunAt: z.string().nullable(),
  lastRunAt: z.string().nullable(),
  pausedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  maxRuns: z.number().int().positive().nullable(),
  runs: z.array(ScheduleRunSchema),
  /**
   * Paired devices that wrote this schedule's work, directly or through their agents. Host-set.
   * A run takes the most limited of them as its owner. Absent means only this computer wrote it.
   */
  deviceOwners: z.array(z.string().max(128)).max(64).optional(),
  // COMPAT(checkInAnswers): added in Amble 0.2.8, optional on the wire. When the Owner last
  // answered an item a check-in raised (or turned it back on). Older hosts omit it.
  checkInAnsweredAt: z.string().optional(),
});
export type StoredSchedule = z.infer<typeof StoredScheduleSchema>;

export const ScheduleSummarySchema = StoredScheduleSchema.omit({
  runs: true,
  routingEntryBlocked: true,
  deviceOwners: true,
}).extend({
  /**
   * COMPAT(scheduleAtReset): derived, never stored. True when the last run was claimed but the
   * host stopped before the message left, so the app offers "Not sent" with Send again.
   */
  lastRunInterrupted: z.boolean().optional(),
});
export type ScheduleSummary = z.infer<typeof ScheduleSummarySchema>;

export interface CreateScheduleInput {
  routingEntryBlocked?: boolean | undefined;
  /** Host-supplied: the paired device this schedule is being written for. */
  deviceOwner?: string | undefined;
  name?: string | null;
  prompt: string;
  taskMode?: PromptTaskMode;
  cadence: ScheduleCadence;
  target: ScheduleTarget;
  /** COMPAT(botRunTarget): optional; absent is this computer. */
  runOn?: ScheduleRunOn;
  contextFrom?: string;
  maxRuns?: number | null;
  expiresAt?: string | null;
  runOnCreate?: boolean | null;
}

export interface UpdateScheduleNewAgentConfig {
  provider?: string;
  model?: string | null;
  modeId?: string | null;
  modeCeiling?: number;
  thinkingOptionId?: string | null;
  archiveOnFinish?: boolean;
  isolation?: "local" | "worktree";
  cwd?: string;
  title?: string | null;
  providerOptions?: NewAgentScheduleConfig["providerOptions"] | null;
  featureValues?: Record<string, unknown> | null;
  systemPrompt?: string | null;
}

export interface UpdateScheduleInput {
  id: string;
  /** Host-supplied: the paired device making this edit. */
  deviceOwner?: string | undefined;
  name?: string | null;
  prompt?: string;
  taskMode?: PromptTaskMode;
  cadence?: ScheduleCadence;
  newAgentConfig?: UpdateScheduleNewAgentConfig;
  /** COMPAT(botRunTarget): optional; `{type:"local"}` clears a Cloud target. */
  runOn?: ScheduleRunOn;
  /** Null stops reading another schedule's result. */
  contextFrom?: string | null;
  briefOutsideText?: boolean;
  briefLeftOut?: string[];
  maxRuns?: number | null;
  expiresAt?: string | null;
  /** The Owner just answered something this check-in raised. */
  checkInAnswered?: boolean;
}

export interface ScheduleExecutionResult {
  agentId: string | null;
  output: string | null;
  /** False only when the run is known to have read nothing from outside. */
  outsideContent?: boolean;
}
