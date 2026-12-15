import { z } from "zod";

// COMPAT(botLiveBrowser): additive wire shapes for the Chords live browser view (ADR-0103).
// Hosts advertise server_info.features.botLiveBrowser; older peers never send or receive these.
export const BotLiveHolderSchema = z.enum(["bot", "human"]);
export const BotLiveRequestStatusSchema = z.enum([
  "waiting",
  "taken",
  "completed",
  "cancelled",
  "expired",
  "interrupted",
]);

export const BotLiveControlStateSchema = z.strictObject({
  botId: z.string().min(1).max(160),
  holder: BotLiveHolderSchema,
  heldBy: z.string().max(160).nullable(),
  request: z
    .strictObject({
      status: BotLiveRequestStatusSchema,
      reason: z.string().max(200),
      requestedAt: z.number().int().nonnegative(),
      expiresAt: z.number().int().nonnegative(),
    })
    .nullable(),
  resumeSnapshotRequired: z.boolean(),
  recoveryRequired: z.boolean(),
  // COMPAT(botLiveBrowserGeneration): rises on every change of holder. Sent only to clients that advertise
  // the capability (ADR-0167); older clients reject the key, so hosts project it away.
  generation: z.number().int().nonnegative().optional(),
});
export type BotLiveControlState = z.infer<typeof BotLiveControlStateSchema>;

export const BotLiveFrameSchema = z.strictObject({
  frameId: z.number().int().nonnegative(),
  dataBase64: z.string().min(1).max(6_000_000),
  mimeType: z.enum(["image/jpeg", "image/png"]),
  width: z.number().int().positive().max(8192),
  height: z.number().int().positive().max(8192),
});
export type BotLiveFrame = z.infer<typeof BotLiveFrameSchema>;

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const Bot = { botId: Id };

export const BotLiveBrowserRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("state"), ...Bot }),
  z.strictObject({ action: z.literal("screenshot"), ...Bot }),
  // COMPAT(agentBrowserPreview, ADR-0362): the tab an agent is driving right now and one secret-safe
  // frame of it. `botId` carries the agent id. Added 2026-11-28; sent only to hosts that advertise
  // features.agentBrowserPreview. Remove the gate no earlier than 2027-11-28.
  z.strictObject({ action: z.literal("preview"), ...Bot }),
  // COMPAT(agentBrowserControl): a person takes a browser tab from the agent driving it, and hands
  // it back. `botId` carries the agent id. Sent only to hosts that advertise
  // features.agentBrowserControl. Model: OpenBot take-over / hand-back (MIT).
  z.strictObject({ action: z.literal("agent_take"), ...Bot }),
  z.strictObject({ action: z.literal("agent_hand_back"), ...Bot }),
  z.strictObject({ action: z.literal("take"), ...Bot }),
  // COMPAT(botLiveBrowserHelpCancel): an Owner ends a waiting help request without taking
  // control, so the Bot stops waiting now. Older hosts reject the unknown action.
  z.strictObject({ action: z.literal("cancel"), ...Bot }),
  z.strictObject({
    action: z.literal("release"),
    ...Bot,
    // COMPAT(botLiveBrowserGeneration): the generation the requester saw. A mismatch changes nothing (ADR-0167).
    expectedGeneration: z.number().int().nonnegative().optional(),
  }),
  z.strictObject({ action: z.literal("acknowledge"), ...Bot }),
  z.strictObject({ action: z.literal("pull_frame"), ...Bot }),
  z.strictObject({ action: z.literal("ack"), ...Bot, frameId: z.number().int().nonnegative() }),
  z.strictObject({
    action: z.literal("input"),
    ...Bot,
    event: z.discriminatedUnion("type", [
      z.strictObject({
        type: z.literal("mouse"),
        action: z.enum(["move", "down", "up"]),
        x: z.number().finite().min(0).max(10000),
        y: z.number().finite().min(0).max(10000),
        button: z.enum(["left", "right", "middle"]).optional(),
      }),
      z.strictObject({
        type: z.literal("wheel"),
        x: z.number().finite().min(0).max(10000),
        y: z.number().finite().min(0).max(10000),
        deltaX: z.number().finite().min(-10000).max(10000),
        deltaY: z.number().finite().min(-10000).max(10000),
      }),
      z.strictObject({
        type: z.literal("key"),
        action: z.enum(["down", "up"]),
        key: z.string().min(1).max(32),
        code: z.string().min(1).max(32),
      }),
      z.strictObject({ type: z.literal("text"), text: z.string().min(1).max(4096) }),
    ]),
  }),
  // COMPAT(botTeachRecorder, ADR-0182): Owner-only, explicit, never automatic. Sent only to hosts that
  // advertise features.botTeachRecorder; older hosts reject these actions as unknown.
  z.strictObject({ action: z.literal("record_start"), ...Bot }),
  z.strictObject({ action: z.literal("record_stop"), ...Bot }),
  // COMPAT(botTeachDrafts, ADR-0162): Owner-only draft list, open and delete. Sent only to hosts that
  // advertise features.botTeachDrafts; older hosts reject these actions as unknown.
  z.strictObject({ action: z.literal("teach_list"), ...Bot }),
  z.strictObject({ action: z.literal("teach_get"), ...Bot, draftId: Id }),
  z.strictObject({ action: z.literal("teach_delete"), ...Bot, draftId: Id }),
  // Nearest stored frame at or just before `at` (epoch ms) from the timeline item.
  z.strictObject({ action: z.literal("stored_frame"), ...Bot, at: z.number().int().nonnegative() }),
]);
export type BotLiveBrowserRequest = z.infer<typeof BotLiveBrowserRequestSchema>;

// COMPAT(botTeachRecorder, ADR-0182): one step the Owner took while holding control. Bounded text only:
// never a field value from a sensitive input, a cookie, a token or a header.
//
// COMPAT(botTeachDrafts, ADR-0162): the step model follows the Puppeteer Replay / DevTools Recorder names
// (`navigate`, `click`, `change`, `keydown`, `scroll`, `waitForElement`) where they overlap. It is a bounded
// Amble subset, not a Replay document. Older clients advertising only `botTeachRecorder` receive the v1
// projection below, so `scroll`, `wait` and `selectors` never reach them.
export const BOT_LIVE_RECORD_STEP_KINDS_V1 = [
  "navigate",
  "click",
  "type",
  "select",
  "check",
  "key",
  "sign_in_required",
] as const;
export const BOT_LIVE_RECORD_STEP_KINDS = [
  ...BOT_LIVE_RECORD_STEP_KINDS_V1,
  "scroll",
  "wait",
] as const;
/** Playwright's selector families, in its generator's order (lower is steadier). */
export const BOT_LIVE_SELECTOR_BY = [
  "testid",
  "role",
  "text",
  "id",
  "name",
  "href",
  "css",
] as const;
export const BotLiveSelectorSchema = z.strictObject({
  by: z.enum(BOT_LIVE_SELECTOR_BY),
  selector: z.string().min(1).max(200),
});
export type BotLiveSelector = z.infer<typeof BotLiveSelectorSchema>;
export const BotLiveRecordedStepSchema = z.strictObject({
  kind: z.enum(BOT_LIVE_RECORD_STEP_KINDS),
  role: z.string().max(40).optional(),
  name: z.string().max(80).optional(),
  hint: z.string().max(120).optional(),
  url: z.string().max(200).optional(),
  value: z.string().max(200).optional(),
  /**
   * COMPAT(botTeachDrafts, ADR-0162): true when the Owner entered or chose an ordinary value.
   * The value itself is never kept; the review shows a parameter marker from `name`.
   */
  entered: z.boolean().optional(),
  inputType: z.string().max(40).optional(),
  /** Ranked selector candidates. None contains a field value. */
  selectors: z.array(BotLiveSelectorSchema).max(8).optional(),
  /** Why the value was withheld; the value itself was never kept. */
  redacted: z.enum(["sensitive_field", "credential_text", "sign_in_page"]).optional(),
});
export type BotLiveRecordedStep = z.infer<typeof BotLiveRecordedStepSchema>;
export const BOT_LIVE_RECORD_MAX_STEPS = 60;

/** COMPAT(botTeachDrafts, ADR-0162): one Owner-only recorded lesson, held on the Owner's computer. */
export const BotTeachDraftSummarySchema = z.strictObject({
  id: z.string().min(1).max(64),
  botId: z.string().min(1).max(160),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
  steps: z.number().int().min(0).max(BOT_LIVE_RECORD_MAX_STEPS),
  title: z.string().max(80),
  truncated: z.boolean(),
});
export type BotTeachDraftSummary = z.infer<typeof BotTeachDraftSummarySchema>;
export const BotTeachDraftSchema = BotTeachDraftSummarySchema.extend({
  steps: z.array(BotLiveRecordedStepSchema).max(BOT_LIVE_RECORD_MAX_STEPS),
  reason: z.enum(["stopped", "released", "limit", "unavailable", "ended", "navigated"]),
});
export type BotTeachDraft = z.infer<typeof BotTeachDraftSchema>;

export const BotLiveRecordingSchema = z.strictObject({
  active: z.boolean(),
  steps: z.number().int().min(0).max(BOT_LIVE_RECORD_MAX_STEPS),
  truncated: z.boolean(),
  startedAt: z.number().int().nonnegative(),
});
export const BotLiveRecordedSchema = z.strictObject({
  steps: z.array(BotLiveRecordedStepSchema).max(BOT_LIVE_RECORD_MAX_STEPS),
  truncated: z.boolean(),
  reason: z.enum(["stopped", "released", "limit", "unavailable", "ended", "navigated"]),
});

export type BotLiveRecorded = z.infer<typeof BotLiveRecordedSchema>;
export type BotLiveRecording = z.infer<typeof BotLiveRecordingSchema>;

export const BotLiveBrowserResultSchema = z.strictObject({
  state: BotLiveControlStateSchema,
  /** True when this caller (not another device) holds control. */
  heldByYou: z.boolean(),
  /** True when this host can open an interactive stream (otherwise take-over is a hold only). */
  interactive: z.boolean(),
  /** Set while capture is stopped because a password/secret field has focus. */
  paused: z.enum(["secret"]).nullable().optional(),
  frame: BotLiveFrameSchema.nullable(),
  // COMPAT(botTeachRecorder, ADR-0182): present only for clients that advertise the capability. Older clients
  // reject unknown keys, so hosts never send them.
  recording: BotLiveRecordingSchema.optional(),
  recorded: BotLiveRecordedSchema.optional(),
  // COMPAT(botTeachDrafts, ADR-0162): Owner-only recorded lessons. Present only for clients that advertise
  // the drafts capability; older clients never receive these keys.
  teachDrafts: z.array(BotTeachDraftSummarySchema).max(64).optional(),
  teachDraft: BotTeachDraftSchema.optional(),
  teachDraftSummary: BotTeachDraftSummarySchema.optional(),
  // COMPAT(agentBrowserPreview, ADR-0362): present only in answer to `preview`, which older clients
  // never send. Null while the agent is not driving a browser.
  preview: z
    .strictObject({ browserId: Id, workspaceId: z.string().min(1).max(1024) })
    .nullable()
    .optional(),
  // COMPAT(agentBrowserControl): who controls the previewed tab. Present only for hosts that
  // advertise the capability; `resumeSnapshotRequired` holds until the agent takes a fresh snapshot.
  agentControl: z
    .strictObject({
      holder: z.enum(["agent", "human"]),
      resumeSnapshotRequired: z.boolean(),
    })
    .optional(),
});
export type BotLiveBrowserResult = z.infer<typeof BotLiveBrowserResultSchema>;

export const BotLiveBrowserCallRequestSchema = z.strictObject({
  type: z.literal("bot.live-browser.request"),
  requestId: Id,
  request: BotLiveBrowserRequestSchema,
});
export const BotLiveBrowserCallResponseSchema = z.strictObject({
  type: z.literal("bot.live-browser.response"),
  payload: z.strictObject({
    requestId: Id,
    result: BotLiveBrowserResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});

/** COMPAT(botLiveBrowserGeneration): peers that predate the generation reject the key. */
export function downgradeLiveBrowserGeneration(result: BotLiveBrowserResult): BotLiveBrowserResult {
  if (result.state.generation === undefined) return result;
  const { generation: _generation, ...state } = result.state;
  return { ...result, state };
}

/** COMPAT(botLiveBrowserGeneration): hosts that predate the generation reject `expectedGeneration`. */
export function downgradeLiveBrowserRequest(request: BotLiveBrowserRequest): BotLiveBrowserRequest {
  if (request.action !== "release" || request.expectedGeneration === undefined) return request;
  const { expectedGeneration: _expected, ...rest } = request;
  return rest;
}

/**
 * COMPAT(botTeachRecorder, ADR-0182): peers that predate the recorder reject `recording` and `recorded`.
 * COMPAT(botTeachDrafts, ADR-0162): they also reject the draft keys.
 */
export function downgradeLiveBrowserRecording(result: BotLiveBrowserResult): BotLiveBrowserResult {
  if (
    result.recording === undefined &&
    result.recorded === undefined &&
    result.teachDrafts === undefined &&
    result.teachDraft === undefined &&
    result.teachDraftSummary === undefined
  )
    return result;
  const {
    recording: _recording,
    recorded: _recorded,
    teachDrafts: _teachDrafts,
    teachDraft: _teachDraft,
    teachDraftSummary: _teachDraftSummary,
    ...rest
  } = result;
  return rest;
}

/**
 * COMPAT(botTeachRecorder, ADR-0182): a client that understands only the first recorder omits the
 * new step kinds and selector fields. Its strict step schema would otherwise reject them.
 */
export function downgradeRecordedSteps(
  steps: readonly BotLiveRecordedStep[],
): BotLiveRecordedStep[] {
  const allowed = new Set<string>(BOT_LIVE_RECORD_STEP_KINDS_V1);
  return steps
    .filter((step) => allowed.has(step.kind))
    .map((step) => {
      const { selectors: _selectors, inputType: _inputType, entered: _entered, ...rest } = step;
      return rest;
    });
}

/** COMPAT(botTeachRecorder, ADR-0182): same projection for the `recorded` reply. */
export function downgradeRecorded(recorded: BotLiveRecorded): BotLiveRecorded {
  const steps = downgradeRecordedSteps(recorded.steps);
  const reason = recorded.reason === "navigated" ? "ended" : recorded.reason;
  return { ...recorded, steps, reason };
}
