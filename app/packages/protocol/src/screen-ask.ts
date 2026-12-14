import { z } from "zod";

/**
 * "Ask about your screen" (desktop). The desktop app sends one question with the text or
 * picture the person approved. The host answers with a model that has no tools and keeps
 * nothing. Local desktop only; nothing here reads a screen.
 */
export const SCREEN_ASK_MAX_QUESTION = 4_000;
export const SCREEN_ASK_MAX_TEXT = 32_000;
export const SCREEN_ASK_MAX_IMAGE_BASE64 = 6_800_000;

const requestId = z.string().min(1).max(200);
const id = z.string().min(1).max(200);

export const ScreenAskImageSchema = z.strictObject({
  mimeType: z.enum(["image/png", "image/jpeg"]),
  data: z.string().min(1).max(SCREEN_ASK_MAX_IMAGE_BASE64),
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
  question: z.string().min(1).max(SCREEN_ASK_MAX_QUESTION),
  text: z.string().max(SCREEN_ASK_MAX_TEXT).optional(),
  image: ScreenAskImageSchema.optional(),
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

export type ScreenAskImage = z.infer<typeof ScreenAskImageSchema>;
export type ScreenAskTarget = z.infer<typeof ScreenAskTargetSchema>;
export type ScreenAskRequest = z.infer<typeof ScreenAskRequestSchema>;
