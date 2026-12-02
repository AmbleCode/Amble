import { z } from "zod";

/**
 * The owner's dangerous-command floor setting (ADR-0230). The host reads and writes
 * `dangerous-commands.json` in its Amble home; the client never sees host paths and never sends
 * rules. `off` only demotes a hardline finding to a warning: the command still reaches the person
 * through the provider's own permission prompt, and the floor is not a sandbox.
 *
 * Every field is a host report, not a client claim. `savedMode` is null when there is no file or it
 * cannot be read, so a client does not present a default as the owner's saved choice.
 */
export const DangerousCommandModeSchema = z.enum(["floor", "off"]);

export const DangerousCommandFileStateSchema = z.enum(["missing", "ok", "unreadable"]);

export const DangerousCommandPolicySnapshotSchema = z
  .object({
    /** What the next permission request will do. */
    effectiveMode: DangerousCommandModeSchema,
    /** What the file says, or null when there is nothing readable to report. */
    savedMode: DangerousCommandModeSchema.nullable(),
    /** Rule ids the owner exempted outside this setting; the switch preserves them untouched. */
    allowRules: z.array(z.string().max(120)).max(200),
    fileState: DangerousCommandFileStateSchema,
    /** Set when `AMBLE_DANGEROUS_COMMAND_FLOOR` decides the mode; the file edit then has no effect. */
    environmentOverride: DangerousCommandModeSchema.nullable(),
  })
  .strict();

export const DangerousCommandPolicyGetRequestSchema = z
  .object({
    type: z.literal("dangerous.commands.get_policy.request"),
    requestId: z.string().min(1).max(256),
  })
  .strict();

export const DangerousCommandPolicyGetResponseSchema = z
  .object({
    type: z.literal("dangerous.commands.get_policy.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(256),
        policy: DangerousCommandPolicySnapshotSchema,
      })
      .strict(),
  })
  .strict();

export const DangerousCommandPolicySetRequestSchema = z
  .object({
    type: z.literal("dangerous.commands.set_policy.request"),
    requestId: z.string().min(1).max(256),
    mode: DangerousCommandModeSchema,
  })
  .strict();

export const DangerousCommandPolicySetResponseSchema = z
  .object({
    type: z.literal("dangerous.commands.set_policy.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(256),
        policy: DangerousCommandPolicySnapshotSchema,
      })
      .strict(),
  })
  .strict();

export type DangerousCommandMode = z.infer<typeof DangerousCommandModeSchema>;
export type DangerousCommandFileState = z.infer<typeof DangerousCommandFileStateSchema>;
export type DangerousCommandPolicySnapshot = z.infer<typeof DangerousCommandPolicySnapshotSchema>;
export type DangerousCommandPolicyGetRequest = z.infer<
  typeof DangerousCommandPolicyGetRequestSchema
>;
export type DangerousCommandPolicyGetResponse = z.infer<
  typeof DangerousCommandPolicyGetResponseSchema
>;
export type DangerousCommandPolicySetRequest = z.infer<
  typeof DangerousCommandPolicySetRequestSchema
>;
export type DangerousCommandPolicySetResponse = z.infer<
  typeof DangerousCommandPolicySetResponseSchema
>;
