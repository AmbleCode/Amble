// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
import { PreviewAuthConfigurationSchema } from "./preview-authentication.js";

const TCP_PORT_RANGE_PATTERN = /^(\d{1,5})-(\d{1,5})$/;

export const AmbleServicePortAllocationSchema = z
  .object({
    range: z.string().trim().regex(TCP_PORT_RANGE_PATTERN).optional(),
    portScript: z.string().trim().min(1).optional(),
  })
  .refine(
    (value) => value.range !== undefined || value.portScript !== undefined,
    "Expected range or portScript",
  )
  .refine((value) => {
    if (!value.range) return true;
    const match = TCP_PORT_RANGE_PATTERN.exec(value.range);
    if (!match) return false;
    const start = Number(match[1]);
    const end = Number(match[2]);
    return start >= 1 && end <= 65_535 && start <= end;
  }, "Expected an inclusive TCP port range from 1-65535");

export function normalizeLifecycleCommands(commands: unknown): string[] {
  if (typeof commands === "string") {
    return commands.trim().length > 0 ? [commands] : [];
  }
  if (!Array.isArray(commands)) {
    return [];
  }
  return commands.filter((command): command is string => {
    return typeof command === "string" && command.trim().length > 0;
  });
}

export const AmbleLifecycleCommandRawSchema = z.union([z.string(), z.array(z.string())]);

export const AmbleScriptEntryRawSchema = z
  .object({
    type: z.unknown().optional(),
    command: z.unknown().optional(),
    port: z.unknown().optional(),
    // Added by Amble: true or false marks a service as a previewable app or not. Read leniently,
    // so any other value is ignored and the service stays shareable.
    app: z.unknown().optional(),
  })
  .passthrough();

export const AmbleWorktreeConfigRawSchema = z
  .object({
    setup: AmbleLifecycleCommandRawSchema.optional(),
    teardown: AmbleLifecycleCommandRawSchema.optional(),
    // Checked by WorktreeConfigSchema, where an invalid value falls back to the default, so it
    // never stops amble.json from being edited or sent to the app.
    teardownTimeoutMs: z.unknown().optional(),
    terminals: z.unknown().optional(),
    servicePorts: AmbleServicePortAllocationSchema.optional(),
    sharedDirectories: z.array(z.string()).max(100).optional(),
    sharedDirectoryMode: z.enum(["link", "copy"]).optional(),
  })
  .passthrough();

/**
 * How a project's preview app shares its backend between connected clients.
 * `shared` runs one app service all clients attach to concurrently; `per-client`
 * asks the host for an independent runtime instance per client. The mode is a
 * declaration only: a client must refuse to open a `per-client` app rather than
 * silently fall back to a shared instance when the host cannot provide one.
 */
export const PreviewBackendModeSchema = z.enum(["shared", "per-client"]);

export const AmblePreviewConfigRawSchema = z
  .object({
    backendMode: PreviewBackendModeSchema.optional(),
    // Keep saved metadata/drafts intact; the feature validates its own declaration.
    authentication: z.unknown().optional(),
  })
  .passthrough();

export const AmbleMetadataGenerationEntrySchema = z
  .object({
    instructions: z.string().optional(),
  })
  .passthrough()
  .catch({});

export const AmbleMetadataGenerationSchema = z
  .object({
    title: AmbleMetadataGenerationEntrySchema.optional(),
    branchName: AmbleMetadataGenerationEntrySchema.optional(),
    commitMessage: AmbleMetadataGenerationEntrySchema.optional(),
    pullRequest: AmbleMetadataGenerationEntrySchema.optional(),
  })
  // COMPAT(projectMetadataAgentTitle): `agentTitle` project metadata prompts were removed
  // in v0.1.96; keep legacy amble.json parseable until 2026-12-16.
  .passthrough()
  .catch({});

export const AmbleConfigRawSchema = z
  .object({
    worktree: AmbleWorktreeConfigRawSchema.optional(),
    scripts: z.record(z.string(), AmbleScriptEntryRawSchema).optional(),
    preview: AmblePreviewConfigRawSchema.optional(),
    metadataGeneration: AmbleMetadataGenerationSchema.optional(),
  })
  .passthrough();

// Node timers can't wait longer than this; a longer delay fires at once.
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export const WorktreeConfigSchema = AmbleWorktreeConfigRawSchema.extend({
  setup: z.unknown().optional().transform(normalizeLifecycleCommands),
  teardown: z.unknown().optional().transform(normalizeLifecycleCommands),
  // Its own catch, so an invalid limit doesn't drop the commands with the rest of the worktree.
  teardownTimeoutMs: z
    .number()
    .int()
    .positive()
    .max(MAX_TIMER_DELAY_MS)
    .optional()
    .catch(undefined),
})
  .passthrough()
  .catch({ setup: [], teardown: [] });

export const ScriptEntrySchema = AmbleScriptEntryRawSchema.catch({});

export const AmblePreviewConfigSchema = AmblePreviewConfigRawSchema.extend({
  backendMode: PreviewBackendModeSchema.optional().default("shared"),
  authentication: PreviewAuthConfigurationSchema.optional().catch(undefined),
}).catch({ backendMode: "shared" });

export const AmbleConfigSchema = AmbleConfigRawSchema.extend({
  worktree: WorktreeConfigSchema.optional(),
  scripts: z.record(z.string(), ScriptEntrySchema).optional().catch({}),
  preview: AmblePreviewConfigSchema.optional(),
  metadataGeneration: AmbleMetadataGenerationSchema.optional(),
})
  .passthrough()
  .catch({});

export const AmbleConfigRevisionSchema = z.object({
  mtimeMs: z.number(),
  size: z.number(),
});

export const ProjectConfigRpcErrorSchema = z.discriminatedUnion("code", [
  z.object({ code: z.literal("project_not_found") }),
  z.object({ code: z.literal("invalid_project_config") }),
  z.object({
    code: z.literal("stale_project_config"),
    currentRevision: AmbleConfigRevisionSchema.nullable(),
  }),
  z.object({ code: z.literal("write_failed") }),
]);

export type AmbleScriptEntryRaw = z.infer<typeof AmbleScriptEntryRawSchema>;
export type PreviewBackendMode = z.infer<typeof PreviewBackendModeSchema>;
export type AmblePreviewConfig = z.infer<typeof AmblePreviewConfigSchema>;
export type AmbleMetadataGenerationEntry = z.infer<typeof AmbleMetadataGenerationEntrySchema>;
export type AmbleMetadataGeneration = z.infer<typeof AmbleMetadataGenerationSchema>;
export type AmbleServicePortAllocation = z.infer<typeof AmbleServicePortAllocationSchema>;
export type AmbleConfigRaw = z.infer<typeof AmbleConfigRawSchema>;
export type AmbleConfig = z.infer<typeof AmbleConfigSchema>;
export type AmbleConfigRevision = z.infer<typeof AmbleConfigRevisionSchema>;
export type ProjectConfigRpcError = z.infer<typeof ProjectConfigRpcErrorSchema>;
