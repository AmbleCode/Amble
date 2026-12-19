// Host orchestration and remote-access configuration (Amble-owned).
// messages.ts imports these and adds them to its unions.
import { z } from "zod";
import { OrchestrationModelRefSchema } from "./host-settings.js";

const WorkerPermissionLevelSchema = z.enum(["ask", "auto", "full"]);

export const MutableOrchestrationConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    maxWorkers: z.number().int().min(1).max(10).optional(),
    maxConcurrentWorkers: z
      .number()
      .int()
      .min(1)
      .max(Number.MAX_SAFE_INTEGER)
      .nullable()
      .optional(),
    /** Opt-in, off when absent: the orchestrating model picks a model per subtask. */
    autoSelectModels: z.boolean().optional(),
    // Null switches the startup override off. Older hosts omit the field.
    workerPermissionLevel: WorkerPermissionLevelSchema.nullable().optional(),
    orchestrator: OrchestrationModelRefSchema.nullable().optional(),
    subAgents: z.array(OrchestrationModelRefSchema).default([]),
  })
  .passthrough();

export type MutableOrchestrationConfig = z.infer<typeof MutableOrchestrationConfigSchema>;

/**
 * Patch shape for `orchestration`. Declared field-by-field (instead of
 * `MutableOrchestrationConfigSchema.partial()`) because zod still applies
 * inner `.default()` values on parse â€” a defaults-bearing partial would
 * overwrite untouched settings with defaults on every patch.
 */
export const OrchestrationConfigPatchSchema = z
  .object({
    workerPermissionLevel: WorkerPermissionLevelSchema.nullable().optional(),
    enabled: z.boolean().optional(),
    maxWorkers: z.number().int().min(1).max(10).optional(),
    maxConcurrentWorkers: z
      .number()
      .int()
      .min(1)
      .max(Number.MAX_SAFE_INTEGER)
      .nullable()
      .optional(),
    autoSelectModels: z.boolean().optional(),
    orchestrator: OrchestrationModelRefSchema.nullable().optional(),
    subAgents: z.array(OrchestrationModelRefSchema).optional(),
  })
  .passthrough();

export type OrchestrationConfigPatch = z.infer<typeof OrchestrationConfigPatchSchema>;

/** Host-owned consent for capabilities offered to authenticated remote principals. */
export const HostRemoteAccessSchema = z
  .object({
    shareApp: z
      .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
      .strict()
      .optional(),
    publish: z
      .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
      .strict()
      .optional(),
    desktop: z
      .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer", "viewer"]) })
      .strict()
      .optional(),
    // COMPAT(desktopControlPolicy): omitted for older clients; absence inherits desktop.
    desktopControl: z
      .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
      .strict()
      .optional(),
    models: z
      .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
      .strict()
      .optional(),
    orchestration: z
      .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
      .strict()
      .optional(),
    // COMPAT(fileTransfer): added 2026-10-27. Absent means no computer may send
    // files into this host's Downloads folder. Remove the absence default after
    // 2027-04-27 once the supported host floor advertises this capability.
    files: z
      .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
      .strict()
      .optional(),
    // COMPAT(hostWakePolicy): optional opt-in replaces legacy device flags only
    // when saved. Config replies include it only for clients requesting it.
    wake: z
      .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
      .strict()
      .optional(),
  })
  .strict();
export type HostRemoteAccess = z.infer<typeof HostRemoteAccessSchema>;
