import { z } from "zod";

/** A local inference runner the guide can set up. */
export const LocalModelRunnerSchema = z.enum(["ollama", "lmstudio"]);

export const LocalModelPrerequisiteIdSchema = z.enum([
  "runner-installed",
  "runner-running",
  "model-available",
  "agent-configured",
]);

/** `satisfied` is done, `missing` is fixable, `manual` is a step Amble does not see. */
export const LocalModelPrerequisiteStatusSchema = z.enum(["satisfied", "missing", "manual"]);

/** A one-tap install the host will run, limited to its fixed recipe list. */
export const LocalModelInstallRecipeSchema = z.object({
  recipeId: z.enum(["ollama-brew"]),
  label: z.string().max(200),
  command: z.string().max(2000),
});

export const LocalModelPrerequisiteSchema = z.object({
  id: LocalModelPrerequisiteIdSchema,
  label: z.string().max(200),
  status: LocalModelPrerequisiteStatusSchema,
  detail: z.string().max(2000),
  fix: z.string().max(2000).nullable(),
  docUrl: z.string().max(2000).nullable(),
  install: LocalModelInstallRecipeSchema.nullable(),
});

/** Ask the host what a local-model setup still needs. */
export const LocalModelInspectRequestSchema = z.object({
  type: z.literal("localmodel.inspect.request"),
  runner: LocalModelRunnerSchema,
  requestId: z.string(),
});

export const LocalModelInspectResponseSchema = z.object({
  type: z.literal("localmodel.inspect.response"),
  payload: z.object({
    runner: LocalModelRunnerSchema,
    status: z.enum(["ready", "blocked"]),
    prerequisites: z.array(LocalModelPrerequisiteSchema),
    requestId: z.string(),
  }),
});

/** Install one host tool the guide needs, from the host's fixed recipe list. */
export const LocalModelInstallRequestSchema = z.object({
  type: z.literal("localmodel.install.request"),
  runner: LocalModelRunnerSchema,
  recipeId: LocalModelInstallRecipeSchema.shape.recipeId,
  confirm: z.literal(true),
  requestId: z.string(),
});

export const LocalModelInstallResponseSchema = z.object({
  type: z.literal("localmodel.install.response"),
  payload: z.object({
    recipeId: LocalModelInstallRecipeSchema.shape.recipeId,
    status: z.enum(["completed", "failed"]),
    message: z.string(),
    requestId: z.string(),
  }),
});

export type LocalModelRunner = z.infer<typeof LocalModelRunnerSchema>;
export type LocalModelPrerequisite = z.infer<typeof LocalModelPrerequisiteSchema>;
export type LocalModelPrerequisiteId = z.infer<typeof LocalModelPrerequisiteIdSchema>;
export type LocalModelInstallRecipe = z.infer<typeof LocalModelInstallRecipeSchema>;
export type LocalModelInspectRequest = z.infer<typeof LocalModelInspectRequestSchema>;
export type LocalModelInspectResponse = z.infer<typeof LocalModelInspectResponseSchema>;
export type LocalModelInstallRequest = z.infer<typeof LocalModelInstallRequestSchema>;
export type LocalModelInstallResponse = z.infer<typeof LocalModelInstallResponseSchema>;
