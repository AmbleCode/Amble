// Portions Copyright (c) 2026 Lovecast Inc. MIT License.
// Modified by Amble.
import { z } from "zod";

export const ENVIRONMENT_RECIPE_FILE = "environments.json";
/** Pre-rename location; hosts read `.amble/environments.json` first. See project-data-folder. */
export const ENVIRONMENT_RECIPE_PATH = ".amble/environments.json";
export const ENVIRONMENT_MAX_RECIPE_BYTES = 64 * 1024;
export const EnvironmentIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/);
const HashSchema = z.string().regex(/^[a-f0-9]{64}$/);

function hasControlCharacters(value: string, includeDelete = false): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 32 || (includeDelete && code === 127)) return true;
  }
  return false;
}
export const EnvironmentScopeSchema = z
  .object({
    projectId: EnvironmentIdSchema,
    workspaceId: EnvironmentIdSchema,
  })
  .strict();
export const EnvironmentActionSchema = z.enum([
  "create",
  "suspend",
  "resume",
  "destroy",
  "reconcile",
]);
export const EnvironmentCommandSchema = z
  .object({
    file: z
      .string()
      .min(1)
      .max(2048)
      .refine((value) => !value.includes("\0") && !value.includes("\r") && !value.includes("\n")),
    args: z
      .array(
        z
          .string()
          .max(4096)
          .refine((value) => !value.includes("\0")),
      )
      .max(64),
    timeoutSeconds: z.number().int().min(1).max(1800).default(300),
  })
  .strict();
export const EnvironmentRecipeSchema = z
  .object({
    id: EnvironmentIdSchema,
    name: z.string().trim().min(1).max(160),
    description: z.string().max(500).optional(),
    create: EnvironmentCommandSchema,
    suspend: EnvironmentCommandSchema.optional(),
    resume: EnvironmentCommandSchema.optional(),
    destroy: EnvironmentCommandSchema,
    reconcile: EnvironmentCommandSchema.optional(),
  })
  .strict()
  .refine((recipe) => Boolean(recipe.suspend) === Boolean(recipe.resume), {
    message: "Configure suspend and resume together.",
  });
export const EnvironmentRecipeFileSchema = z
  .object({
    version: z.literal(1),
    recipes: z.array(EnvironmentRecipeSchema).max(32),
  })
  .strict()
  .refine((file) => new Set(file.recipes.map((recipe) => recipe.id)).size === file.recipes.length, {
    message: "Recipe identifiers must be unique.",
  });

// No pairing secrets, identity-file paths, shell proxy commands or inline environment values.
const RemoteRootSchema = z
  .string()
  .min(1)
  .max(2048)
  .refine(
    (value) =>
      !hasControlCharacters(value) &&
      !value.split(/[\\/]/).includes("..") &&
      (value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value)),
  );
export const EnvironmentConnectionSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("ssh"),
      host: z
        .string()
        .min(1)
        .max(253)
        .regex(/^[a-zA-Z0-9][a-zA-Z0-9.:-]*$/),
      port: z.number().int().min(1).max(65535),
      username: z
        .string()
        .min(1)
        .max(64)
        .regex(/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/),
      projectRoot: RemoteRootSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("amble"),
      // Existing socket/pipe/direct/relay connection identities contain path and URL separators.
      // Only the client saved-connection owner may resolve this opaque identity.
      connectionId: z
        .string()
        .min(1)
        .max(2048)
        .refine((value) => !hasControlCharacters(value, true)),
      projectRoot: RemoteRootSchema,
    })
    .strict(),
]);
export const EnvironmentRecipeResultSchema = z
  .object({
    schemaVersion: z.literal(1),
    resourceId: EnvironmentIdSchema,
    connection: EnvironmentConnectionSchema,
  })
  .strict();
export const EnvironmentConnectTargetSchema = z
  .object({
    scope: EnvironmentScopeSchema,
    runtimeId: EnvironmentIdSchema,
    runtimeRevision: z.number().int().nonnegative(),
    connection: EnvironmentConnectionSchema,
  })
  .strict();
export const EnvironmentReconcileResultSchema = z
  .object({
    schemaVersion: z.literal(1),
    state: z.enum(["running", "suspended", "destroyed", "unknown"]),
    resourceId: EnvironmentIdSchema.optional(),
    connection: EnvironmentConnectionSchema.optional(),
  })
  .strict();
export const EnvironmentStateSchema = z.enum([
  "creating",
  "running",
  "suspending",
  "suspended",
  "resuming",
  "destroying",
  "reconciling",
  "destroyed",
  "unknown",
]);
export const EnvironmentErrorCodeSchema = z.enum([
  "ENVIRONMENT_DENIED",
  "ENVIRONMENT_INVALID",
  "ENVIRONMENT_CONFLICT",
  "ENVIRONMENT_REVIEW_EXPIRED",
  "ENVIRONMENT_BUSY",
  "ENVIRONMENT_UNSUPPORTED",
  "ENVIRONMENT_UNKNOWN",
  "ENVIRONMENT_STORAGE",
  "ENVIRONMENT_DISPOSED",
  "ENVIRONMENT_CONNECTION_FAILED",
]);
export const EnvironmentRuntimeSchema = z
  .object({
    runtimeId: EnvironmentIdSchema,
    scope: EnvironmentScopeSchema,
    recipeId: EnvironmentIdSchema,
    recipeName: z.string().max(160),
    recipeHash: HashSchema,
    revision: z.number().int().nonnegative(),
    state: EnvironmentStateSchema,
    updatedAt: z.number().int().nonnegative(),
    operationId: EnvironmentIdSchema,
    lastAction: EnvironmentActionSchema,
    availableActions: z.array(EnvironmentActionSchema).max(5),
    connectionType: z.enum(["ssh", "amble"]).nullable(),
    diagnostic: EnvironmentErrorCodeSchema.nullable(),
  })
  .strict();
export const EnvironmentReviewSchema = z
  .object({
    reviewId: EnvironmentIdSchema,
    scope: EnvironmentScopeSchema,
    action: EnvironmentActionSchema,
    recipeId: EnvironmentIdSchema,
    recipeName: z.string().max(160),
    recipeHash: HashSchema,
    catalogHash: HashSchema,
    runtimeRevision: z.number().int().nonnegative(),
    command: EnvironmentCommandSchema,
    expiresAt: z.number().int().nonnegative(),
  })
  .strict();
export const EnvironmentSnapshotSchema = z
  .object({
    kind: z.literal("snapshot"),
    catalog: EnvironmentRecipeFileSchema.nullable(),
    contents: z.string().max(ENVIRONMENT_MAX_RECIPE_BYTES),
    catalogHash: HashSchema,
    diagnostic: EnvironmentErrorCodeSchema.nullable(),
    runtime: EnvironmentRuntimeSchema.nullable(),
  })
  .strict();
export const WorkspaceEnvironmentsRequestSchema = z
  .object({
    type: z.literal("workspace.environments.request"),
    requestId: EnvironmentIdSchema,
    scope: EnvironmentScopeSchema,
    command: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("list") }).strict(),
      z
        .object({
          kind: z.literal("save"),
          expectedHash: HashSchema,
          contents: z.string().max(ENVIRONMENT_MAX_RECIPE_BYTES),
        })
        .strict(),
      z
        .object({
          kind: z.literal("review"),
          action: EnvironmentActionSchema,
          recipeId: EnvironmentIdSchema.optional(),
        })
        .strict(),
      z
        .object({
          kind: z.literal("execute"),
          reviewId: EnvironmentIdSchema,
          operationId: EnvironmentIdSchema,
        })
        .strict(),
      z.object({ kind: z.literal("cancel"), operationId: EnvironmentIdSchema }).strict(),
      z.object({ kind: z.literal("connect") }).strict(),
    ]),
  })
  .strict();
export const EnvironmentDataSchema = z.discriminatedUnion("kind", [
  EnvironmentSnapshotSchema,
  z.object({ kind: z.literal("review"), review: EnvironmentReviewSchema }).strict(),
  z.object({ kind: z.literal("runtime"), runtime: EnvironmentRuntimeSchema }).strict(),
  z.object({ kind: z.literal("connection"), target: EnvironmentConnectTargetSchema }).strict(),
]);
export const WorkspaceEnvironmentsResponseSchema = z
  .object({
    type: z.literal("workspace.environments.response"),
    payload: z.discriminatedUnion("ok", [
      z
        .object({
          requestId: EnvironmentIdSchema,
          ok: z.literal(true),
          data: EnvironmentDataSchema,
        })
        .strict(),
      z
        .object({
          requestId: EnvironmentIdSchema,
          ok: z.literal(false),
          error: z
            .object({
              code: EnvironmentErrorCodeSchema,
              message: z.string().max(400),
            })
            .strict(),
        })
        .strict(),
    ]),
  })
  .strict();

export type EnvironmentScope = z.infer<typeof EnvironmentScopeSchema>;
export type EnvironmentAction = z.infer<typeof EnvironmentActionSchema>;
export type EnvironmentCommand = z.infer<typeof EnvironmentCommandSchema>;
export type EnvironmentRecipe = z.infer<typeof EnvironmentRecipeSchema>;
export type EnvironmentRecipeFile = z.infer<typeof EnvironmentRecipeFileSchema>;
export type EnvironmentConnection = z.infer<typeof EnvironmentConnectionSchema>;
export type EnvironmentConnectTarget = z.infer<typeof EnvironmentConnectTargetSchema>;
export type EnvironmentRecipeResult = z.infer<typeof EnvironmentRecipeResultSchema>;
export type EnvironmentRuntime = z.infer<typeof EnvironmentRuntimeSchema>;
export type EnvironmentReview = z.infer<typeof EnvironmentReviewSchema>;
export type EnvironmentSnapshot = z.infer<typeof EnvironmentSnapshotSchema>;
export type EnvironmentErrorCode = z.infer<typeof EnvironmentErrorCodeSchema>;
export type WorkspaceEnvironmentsRequest = z.infer<typeof WorkspaceEnvironmentsRequestSchema>;
export type WorkspaceEnvironmentsResponse = z.infer<typeof WorkspaceEnvironmentsResponseSchema>;
export type EnvironmentData = z.infer<typeof EnvironmentDataSchema>;
