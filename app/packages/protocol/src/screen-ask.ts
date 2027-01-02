import { z } from "zod";

/**
 * "Ask about your screen" (desktop). The desktop app sends a question with the text or
 * picture the person approved, and on a follow-up the earlier turns. The host answers with a model that has no tools and keeps
 * nothing. Local desktop only; nothing here reads a screen.
 */
export const SCREEN_ASK_MAX_QUESTION = 4_000;
export const SCREEN_ASK_MAX_TEXT = 32_000;
export const SCREEN_ASK_MAX_IMAGE_BASE64 = 6_800_000;
export const SCREEN_ASK_MAX_ANSWER = 8_000;
/** Earlier questions and answers a follow-up may carry. */
export const SCREEN_ASK_MAX_HISTORY = 10;

const requestId = z.string().min(1).max(200);
const id = z.string().min(1).max(200);

export const ScreenAskImageSchema = z.object({
  mimeType: z.enum(["image/png", "image/jpeg"]),
  data: z.string().min(1).max(SCREEN_ASK_MAX_IMAGE_BASE64),
});

export const ScreenAskTurnSchema = z.object({
  question: z.string().min(1).max(SCREEN_ASK_MAX_QUESTION),
  answer: z.string().max(SCREEN_ASK_MAX_ANSWER),
});

export const ScreenAskTargetsRequestSchema = z.object({
  type: z.literal("screen_ask.targets.list.request"),
  requestId,
});

export const ScreenAskRequestSchema = z.object({
  type: z.literal("screen_ask.ask.request"),
  requestId,
  provider: id,
  model: id,
  // COMPAT(screenAskEffort): added 2026-12-30. Sent only to hosts with that feature.
  thinkingOptionId: id.optional(),
  question: z.string().min(1).max(SCREEN_ASK_MAX_QUESTION),
  text: z.string().max(SCREEN_ASK_MAX_TEXT).optional(),
  image: ScreenAskImageSchema.optional(),
  // COMPAT(screenAskFollowUp): added 2026-12-27. Sent only to hosts with that feature.
  history: z.array(ScreenAskTurnSchema).max(SCREEN_ASK_MAX_HISTORY).optional(),
});

export const ScreenAskTargetSchema = z.object({
  provider: id,
  providerLabel: z.string(),
  models: z.array(z.object({ id, label: z.string() })),
});

export const ScreenAskTargetsResponseSchema = z.object({
  type: z.literal("screen_ask.targets.list.response"),
  payload: z.object({
    requestId,
    targets: z.array(ScreenAskTargetSchema),
    error: z.string().optional(),
  }),
});

export const ScreenAskResponseSchema = z.object({
  type: z.literal("screen_ask.ask.response"),
  payload: z.object({
    requestId,
    answer: z.string().optional(),
    error: z.string().optional(),
  }),
});

export type ScreenAskTurn = z.infer<typeof ScreenAskTurnSchema>;
export type ScreenAskImage = z.infer<typeof ScreenAskImageSchema>;
export type ScreenAskTarget = z.infer<typeof ScreenAskTargetSchema>;
export type ScreenAskRequest = z.infer<typeof ScreenAskRequestSchema>;
