import { z } from "zod";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const kind = z.enum(["setup-import", "plugin", "mcp", "skill"]);
const portablePath = z
  .string()
  .min(1)
  .max(300)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !Array.from(value).some(
        (character) =>
          character === "\\" ||
          character === ":" ||
          character.charCodeAt(0) < 32 ||
          character.charCodeAt(0) === 127,
      ) &&
      value.split("/").every((part) => part && part !== "." && part !== ".."),
  );
export const ConfigurationSelectionSchema = z.strictObject({
  kind,
  id: z.string().min(1).max(200),
});
export const SelectedConfigurationDraftSchema = z.strictObject({
  kind,
  source: z.string().min(1).max(2000),
  version: z.string().min(1).max(120),
  files: z.array(z.strictObject({ path: portablePath, content: z.string().max(65536) })).max(64),
  inventoryComplete: z.boolean(),
  missingCompanions: z.number().int().min(0).max(1024).optional(),
  previous: z
    .strictObject({ sourceDigest: hash, version: z.string().max(120), binding: hash })
    .optional(),
});
export type SelectedConfigurationDraft = z.infer<typeof SelectedConfigurationDraftSchema>;
export const ConfigurationPreflightResultSchema = z.strictObject({
  version: z.literal(1),
  status: z.enum(["complete", "incomplete", "unavailable"]),
  diagnostic: z
    .enum(["CONFIGURATION_PREFLIGHT_INVALID", "CONFIGURATION_PREFLIGHT_INCOMPLETE"])
    .nullable(),
  binding: hash.nullable(),
  sourceDigest: hash.nullable(),
  findings: z
    .array(
      z.strictObject({
        code: z.enum([
          "EXECUTABLE_COMPANION",
          "INSTALL_SCRIPT",
          "COMMAND",
          "BROAD_PERMISSION",
          "KNOWN_SECRET",
          "DUPLICATE_HOOK",
          "CONFLICTING_HOOK",
          "PROVENANCE_CHANGED",
          "SCAN_INCOMPLETE",
        ]),
        severity: z.enum(["information", "review", "risk"]),
        file: z.number().int().nonnegative().max(63).nullable(),
      }),
    )
    .max(600),
  filesScanned: z.number().int().nonnegative().max(64),
  bytesScanned: z.number().int().nonnegative().max(262144),
  staticOnly: z.literal(true),
  executionAuthorized: z.literal(false),
});
export const ConfigurationPreflightRequestSchema = z.strictObject({
  type: z.literal("host.configuration.preflight.request"),
  requestId: z.string().min(1).max(200),
  projectId: z.string().min(1).max(200).optional(),
  selection: ConfigurationSelectionSchema,
  /** Explicit editor/preview text, scanned as inert advice; never an apply authority. */
  draft: SelectedConfigurationDraftSchema.optional(),
});
export type ConfigurationPreflightRequest = z.infer<typeof ConfigurationPreflightRequestSchema>;
export const ConfigurationPreflightResponseSchema = z.strictObject({
  type: z.literal("host.configuration.preflight.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    projectId: z.string().min(1).max(200).optional(),
    selection: ConfigurationSelectionSchema,
    result: ConfigurationPreflightResultSchema,
  }),
});
export type ConfigurationPreflightResponse = z.infer<typeof ConfigurationPreflightResponseSchema>;
