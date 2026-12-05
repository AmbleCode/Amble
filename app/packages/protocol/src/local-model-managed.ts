import { z } from "zod";

const ModelSchema = z.object({
  id: z.string().max(100),
  name: z.string().max(200),
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  downloadBytes: z.number().int().positive(),
  license: z.string().max(100),
});
const JobSchema = z.object({
  modelId: z.string(),
  phase: z.enum(["checking", "downloading", "verified", "cancelled", "failed"]),
  message: z.string().max(500),
  completedBytes: z.number().nonnegative(),
  totalBytes: z.number().nonnegative(),
  code: z.string().nullable(),
});

/** Model downloads are explicit. Ollama itself is installed and started by the user. */
export const ManagedLocalModelRequestSchema = z
  .object({
    type: z.literal("localmodel.managed.request"),
    requestId: z.string(),
    operation: z.enum(["status", "pull", "cancel-pull"]),
    modelId: z.string().max(100).optional(),
    confirmedLicense: z.string().max(100).optional(),
    confirmedModelBytes: z.number().int().nonnegative().optional(),
  })
  .strict();

export const ManagedLocalModelResponseSchema = z
  .object({
    type: z.literal("localmodel.managed.response"),
    payload: z.object({
      requestId: z.string(),
      ollama: z.enum(["running", "unavailable"]),
      installed: z.boolean(),
      models: z.array(ModelSchema),
      job: JobSchema.nullable(),
      diagnostic: z.object({ code: z.string(), message: z.string() }).optional(),
    }),
  })
  .strict();

export type ManagedLocalModelInput = Omit<
  z.infer<typeof ManagedLocalModelRequestSchema>,
  "type" | "requestId"
>;
export type ManagedLocalModelResult = Omit<
  z.infer<typeof ManagedLocalModelResponseSchema>["payload"],
  "requestId"
>;
