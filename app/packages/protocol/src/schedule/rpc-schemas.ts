// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
import { PromptTaskModeSchema } from "../task-mode.js";
import {
  ScheduleCadenceSchema,
  ScheduleRunOnSchema,
  ScheduleRunSchema,
  ScheduleSummarySchema,
  StoredScheduleSchema,
  ScheduleTargetSchema,
} from "./types.js";

const ScheduleCreateNewAgentConfigSchema = ScheduleTargetSchema.options[1].shape.config;

const ScheduleCreateTargetSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("self"),
    agentId: z.guid(),
  }),
  z.object({
    type: z.literal("agent"),
    agentId: z.guid(),
  }),
  z.object({
    type: z.literal("new-agent"),
    config: ScheduleCreateNewAgentConfigSchema,
  }),
]);

export const ScheduleCreateRequestSchema = z.object({
  type: z.literal("schedule/create"),
  requestId: z.string(),
  prompt: z.string().min(1),
  taskMode: PromptTaskModeSchema.optional(),
  name: z.string().optional(),
  cadence: ScheduleCadenceSchema,
  target: ScheduleCreateTargetSchema,
  // COMPAT(botRunTarget): optional; absent is this computer.
  runOn: ScheduleRunOnSchema.optional(),
  // COMPAT(scheduleContextFrom): sent only to a host that advertises it.
  contextFrom: z.string().min(1).optional(),
  maxRuns: z.number().int().positive().optional(),
  expiresAt: z.string().optional(),
  runOnCreate: z.boolean().optional(),
});

export const ScheduleListRequestSchema = z.object({
  type: z.literal("schedule/list"),
  requestId: z.string(),
});

export const ScheduleInspectRequestSchema = z.object({
  type: z.literal("schedule/inspect"),
  requestId: z.string(),
  scheduleId: z.string(),
});

export const ScheduleLogsRequestSchema = z.object({
  type: z.literal("schedule/logs"),
  requestId: z.string(),
  scheduleId: z.string(),
});

/** Writes a finished run's chat notice again from the saved run. It never runs the work again. */
export const ScheduleResendNoticeRequestSchema = z.object({
  type: z.literal("schedule/resend_notice"),
  requestId: z.string(),
  scheduleId: z.string(),
  runId: z.string(),
});

export const SchedulePauseRequestSchema = z.object({
  type: z.literal("schedule/pause"),
  requestId: z.string(),
  scheduleId: z.string(),
});

export const ScheduleResumeRequestSchema = z.object({
  type: z.literal("schedule/resume"),
  requestId: z.string(),
  scheduleId: z.string(),
});

export const ScheduleDeleteRequestSchema = z.object({
  type: z.literal("schedule/delete"),
  requestId: z.string(),
  scheduleId: z.string(),
});

export const ScheduleRunOnceRequestSchema = z.object({
  type: z.literal("schedule/run-once"),
  requestId: z.string(),
  scheduleId: z.string(),
});

// Cancel only a captured run. The host resolves its live accepted capability;
// callers cannot provide a provider turn, message ID or admission callback.
export const ScheduleCancelRunRequestSchema = z.strictObject({
  type: z.literal("schedule/cancel-run"),
  requestId: z.string().min(1),
  scheduleId: z.string().min(1),
  runId: z.string().min(1),
});

// Derive the update shape from the create shape so the two cannot drift, while
// retaining the update-only null values that clear a stored option.
const ScheduleUpdateNewAgentConfigSchema = ScheduleCreateNewAgentConfigSchema.omit({
  mcpServers: true,
})
  .partial()
  .extend({
    model: z.string().trim().min(1).nullable().optional(),
    modeId: z.string().trim().min(1).nullable().optional(),
    thinkingOptionId: z.string().trim().min(1).nullable().optional(),
    providerOptions: z.record(z.string(), z.json()).nullable().optional(),
    featureValues: z.record(z.string(), z.unknown()).nullable().optional(),
    systemPrompt: z.string().nullable().optional(),
  });

export const ScheduleUpdateRequestSchema = z.object({
  type: z.literal("schedule/update"),
  requestId: z.string(),
  scheduleId: z.string(),
  name: z.string().nullable().optional(),
  prompt: z.string().min(1).optional(),
  taskMode: PromptTaskModeSchema.optional(),
  cadence: ScheduleCadenceSchema.optional(),
  newAgentConfig: ScheduleUpdateNewAgentConfigSchema.optional(),
  // COMPAT(botRunTarget): optional; `{type:"local"}` clears a Cloud target.
  briefOutsideText: z.boolean().optional(),
  briefLeftOut: z.array(z.string().max(128)).max(200).optional(),
  runOn: ScheduleRunOnSchema.optional(),
  // COMPAT(scheduleContextFrom): sent only to a host that advertises it. Null clears it.
  contextFrom: z.string().min(1).nullable().optional(),
  maxRuns: z.number().int().positive().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  // COMPAT(checkInAnswers): older hosts ignore it.
  checkInAnswered: z.boolean().optional(),
});

export const ScheduleCreateResponseSchema = z.object({
  type: z.literal("schedule/create/response"),
  payload: z.object({
    requestId: z.string(),
    schedule: ScheduleSummarySchema.nullable(),
    error: z.string().nullable(),
  }),
});

export const ScheduleListResponseSchema = z.object({
  type: z.literal("schedule/list/response"),
  payload: z.object({
    requestId: z.string(),
    schedules: z.array(ScheduleSummarySchema),
    error: z.string().nullable(),
    /** Set when active schedules exist but the scheduler has not run since this time. */
    schedulerStalledSince: z.string().nullable().optional(),
  }),
});

export const ScheduleInspectResponseSchema = z.object({
  type: z.literal("schedule/inspect/response"),
  payload: z.object({
    requestId: z.string(),
    schedule: StoredScheduleSchema.nullable(),
    error: z.string().nullable(),
  }),
});

export const ScheduleLogsResponseSchema = z.object({
  type: z.literal("schedule/logs/response"),
  payload: z.object({
    requestId: z.string(),
    runs: z.array(ScheduleRunSchema),
    error: z.string().nullable(),
  }),
});

export const ScheduleResendNoticeResponseSchema = z.object({
  type: z.literal("schedule/resend_notice/response"),
  payload: z.object({
    requestId: z.string(),
    run: ScheduleRunSchema.nullable(),
    error: z.string().nullable(),
  }),
});

export const SchedulePauseResponseSchema = z.object({
  type: z.literal("schedule/pause/response"),
  payload: z.object({
    requestId: z.string(),
    schedule: ScheduleSummarySchema.nullable(),
    error: z.string().nullable(),
  }),
});

export const ScheduleResumeResponseSchema = z.object({
  type: z.literal("schedule/resume/response"),
  payload: z.object({
    requestId: z.string(),
    schedule: ScheduleSummarySchema.nullable(),
    error: z.string().nullable(),
  }),
});

export const ScheduleDeleteResponseSchema = z.object({
  type: z.literal("schedule/delete/response"),
  payload: z.object({
    requestId: z.string(),
    scheduleId: z.string(),
    error: z.string().nullable(),
  }),
});

export const ScheduleRunOnceResponseSchema = z.object({
  type: z.literal("schedule/run-once/response"),
  payload: z.object({
    requestId: z.string(),
    schedule: StoredScheduleSchema.nullable(),
    error: z.string().nullable(),
  }),
});

export const ScheduleCancelRunResponseSchema = z.object({
  type: z.literal("schedule/cancel-run/response"),
  payload: z.object({
    requestId: z.string().min(1),
    scheduleId: z.string().min(1),
    runId: z.string().min(1),
    // "settled" proves the original captured run ended, including natural
    // completion. It proves neither cancellation causality nor a saved row commit.
    status: z.enum(["settled", "refused", "not_running", "not_current", "unavailable"]),
    error: z.string().max(1024).nullable(),
  }),
});

export const ScheduleUpdateResponseSchema = z.object({
  type: z.literal("schedule/update/response"),
  payload: z.object({
    requestId: z.string(),
    schedule: StoredScheduleSchema.nullable(),
    error: z.string().nullable(),
  }),
});
