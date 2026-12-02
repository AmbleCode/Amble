import { z } from "zod";

const id = z.string().min(1).max(500);
function withinJsonBound(value: unknown, limit: number): boolean {
  try {
    return JSON.stringify(value).length <= limit;
  } catch {
    return false;
  }
}
export const RemoteModelRefSchema = z
  .object({
    sourceServerId: id,
    provider: id,
    model: id,
  })
  .strict();
export type RemoteModelRef = z.infer<typeof RemoteModelRefSchema>;
export const RemoteModelSelectionsSchema = z.array(RemoteModelRefSchema).max(32);
export const RemoteModelFailureSchema = z.enum([
  "REMOTE_MODEL_OFFLINE",
  "REMOTE_MODEL_DENIED",
  "REMOTE_MODEL_LIMIT_REACHED",
  "REMOTE_MODEL_BUSY",
  "REMOTE_MODEL_CANCELED",
  "REMOTE_MODEL_TIMEOUT",
  "REMOTE_MODEL_FAILED",
]);
/** Request-scoped provider diagnostics, scrubbed by the source host before sharing. */
export const RemoteModelFailureDetailsSchema = z
  .object({
    message: z.string().min(1).max(4096),
    diagnostic: z.string().max(8192).optional(),
  })
  .strict();
export type RemoteModelFailureDetails = z.infer<typeof RemoteModelFailureDetailsSchema>;

export function remoteModelFailureMessage(code: z.infer<typeof RemoteModelFailureSchema>): string {
  switch (code) {
    case "REMOTE_MODEL_OFFLINE":
      return "The model's source computer is offline. Reconnect it and retry.";
    case "REMOTE_MODEL_DENIED":
      return "Access to this shared model was denied. Check model sharing on the source computer.";
    case "REMOTE_MODEL_LIMIT_REACHED":
      return "The source computer's daily model lending limit was reached. Wait for its daily reset or ask its owner to change the limit.";
    case "REMOTE_MODEL_BUSY":
      return "The source computer is busy with other model requests. Retry when a request finishes.";
    case "REMOTE_MODEL_CANCELED":
      return "The shared model request was canceled.";
    case "REMOTE_MODEL_TIMEOUT":
      return "The shared model request timed out. Check the provider on the source computer and retry.";
    case "REMOTE_MODEL_FAILED":
      return "The shared model request failed without further details. Check the provider logs on the source computer.";
  }
}
const ToolCallSchema = z.object({ id, name: id, arguments: z.string().max(131072) }).strict();
export const RemoteModelInputSchema = z
  .object({
    messages: z
      .array(
        z
          .object({
            role: z.enum(["system", "user", "assistant", "tool"]),
            content: z.string().max(131072),
            toolCalls: z.array(ToolCallSchema).max(32).optional(),
            toolCallId: id.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(256),
    tools: z
      .array(
        z
          .object({
            name: id,
            description: z.string().max(4000),
            parameters: z.record(z.string(), z.unknown()),
          })
          .strict(),
      )
      .max(32)
      .optional(),
  })
  .strict()
  .refine((value) => withinJsonBound(value, 524288), "Remote input too large");
export const RemoteModelOutputSchema = z
  .object({
    text: z.string().max(131072),
    toolCalls: z.array(ToolCallSchema).max(32).optional(),
  })
  .strict()
  .refine((value) => withinJsonBound(value, 262144), "Remote output too large");
export const RemoteModelResultSchema = z.union([
  z.object({ value: RemoteModelOutputSchema }).strict(),
  z.object({ error: RemoteModelFailureSchema }).strict(),
]);
export type RemoteModelInput = z.infer<typeof RemoteModelInputSchema>;
export type RemoteModelOutput = z.infer<typeof RemoteModelOutputSchema>;
export type RemoteModelResult = z.infer<typeof RemoteModelResultSchema>;

export const RemoteModelsGetRequestSchema = z.object({
  type: z.literal("remote.models.get.request"),
  requestId: id,
});
export const RemoteModelsSetRequestSchema = z.object({
  type: z.literal("remote.models.set.request"),
  requestId: id,
  selections: RemoteModelSelectionsSchema,
  /**
   * Display labels for the source computers, keyed by their server id. The
   * execution host names each computer's remote provider with its label so a
   * model from another computer reads as that computer. Optional: an older
   * client sends no labels and the host falls back to the server id.
   */
  sourceLabels: z
    .record(z.string().max(200), z.string().max(120))
    .refine((value) => Object.keys(value).length <= 64, "Too many source labels")
    .optional(),
});
export const RemoteModelsGetResponseSchema = z.object({
  type: z.literal("remote.models.get.response"),
  payload: z.object({
    requestId: id,
    selections: RemoteModelSelectionsSchema,
    sourceProviders: z.array(id).max(1000),
  }),
});
export const RemoteModelsSetResponseSchema = z.object({
  type: z.literal("remote.models.set.response"),
  payload: z.object({ requestId: id, selections: RemoteModelSelectionsSchema }),
});
export const RemoteModelsRegisterRequestSchema = z.object({
  type: z.literal("remote.models.register.request"),
  requestId: id,
  sourceServerId: id,
  models: z
    .array(z.object({ provider: id, model: id }).strict())
    .min(1)
    .max(32),
});
export const RemoteModelsRegisterResponseSchema = z.object({
  type: z.literal("remote.models.register.response"),
  payload: z.object({ requestId: id, subscriptionId: id }),
});
export const RemoteModelsExecuteSchema = z.object({
  type: z.literal("remote.models.execute"),
  payload: z.object({
    subscriptionId: id,
    completionId: id,
    model: RemoteModelRefSchema,
    input: RemoteModelInputSchema,
  }),
});
export const RemoteModelsCancelSchema = z.object({
  type: z.literal("remote.models.cancel"),
  payload: z.object({ subscriptionId: id, completionId: id }),
});
export const RemoteModelsReplySchema = z.object({
  type: z.literal("remote.models.reply"),
  subscriptionId: id,
  requestId: id,
  result: RemoteModelResultSchema,
  failure: RemoteModelFailureDetailsSchema.optional(),
});
export const RemoteModelsCompleteRequestSchema = z.object({
  type: z.literal("remote.models.complete.request"),
  requestId: id,
  provider: id,
  model: id,
  input: RemoteModelInputSchema,
});
export const RemoteModelsCompleteResponseSchema = z.object({
  type: z.literal("remote.models.complete.response"),
  payload: z.object({ requestId: id, subscriptionId: id }),
});
export const RemoteModelsCompletedSchema = z.object({
  type: z.literal("remote.models.completed"),
  payload: z.object({
    subscriptionId: id,
    result: RemoteModelResultSchema,
    failure: RemoteModelFailureDetailsSchema.optional(),
  }),
});
