import { z } from "zod";

export const PROMPT_REFINEMENT_MAX_CHARS = 16000;
export const PromptRefinementInputSchema = z.strictObject({
  cwd: z.string().min(1).max(4096),
  workspaceId: z.string().min(1).max(160),
  agentId: z.string().min(1).max(160).optional(),
  selection: z.strictObject({
    provider: z.string().min(1).max(160),
    model: z.string().min(1).max(256),
    thinkingOptionId: z.string().min(1).max(160).optional(),
  }),
  text: z.string().min(1).max(PROMPT_REFINEMENT_MAX_CHARS),
});
export type PromptRefinementInput = z.infer<typeof PromptRefinementInputSchema>;
export const PromptRefinementOutputSchema = z.strictObject({
  text: z.string().trim().min(1).max(PROMPT_REFINEMENT_MAX_CHARS),
});
export const PromptRefinementRequestSchema = z.strictObject({
  type: z.literal("composer.refine.request"),
  requestId: z.string().min(1).max(160),
  input: PromptRefinementInputSchema,
});
/** Cancels only this connection's matching request, without touching the chat run. */
export const PromptRefinementCancelSchema = z.strictObject({
  type: z.literal("composer.refine.cancel"),
  requestId: z.string().min(1).max(160),
  workspaceId: z.string().min(1).max(160),
});
export const PromptRefinementResponseSchema = z.strictObject({
  type: z.literal("composer.refine.response"),
  payload: z.strictObject({
    requestId: z.string(),
    workspaceId: z.string(),
    text: z.string().max(PROMPT_REFINEMENT_MAX_CHARS).nullable(),
    error: z
      .string()
      .regex(/^PROMPT_REFINEMENT_[A-Z_]+$/)
      .nullable(),
  }),
});
