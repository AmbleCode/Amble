import { z } from "zod";
import {
  CloudAdditionalRepositoriesSchema,
  CloudSetupScriptSchema,
  CloudEnvironmentVariablesSchema,
} from "./cloud-workspaces.js";
import { HostDirectoryOfferSchema } from "./host-directory.js";
import { OwnerInvitationSchema } from "./remote-access.js";

const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const instant = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative().max(100000);
export const CloudRuntimeBootstrapSchema = z
  .object({
    computerId: id,
    projectId: id,
    name: z.string().min(1).max(120),
    repository: z
      .object({
        url: z
          .url()
          .max(2048)
          .refine((value) => {
            const url = new URL(value);
            return (
              url.protocol === "https:" &&
              !url.username &&
              !url.password &&
              !url.search &&
              !url.hash
            );
          }),
        ref: z
          .string()
          .min(1)
          .max(200)
          .regex(/^[A-Za-z0-9][A-Za-z0-9/._-]*$/)
          .optional(),
        additional: CloudAdditionalRepositoriesSchema.optional(),
      })
      .strict()
      .optional(),
    /** Run once after the repositories are cloned. */
    setupScript: CloudSetupScriptSchema.optional(),
    /** Variables and decrypted secrets copied to the host process environment. */
    environment: z
      .object({
        variables: CloudEnvironmentVariablesSchema.optional(),
        secrets: CloudEnvironmentVariablesSchema.optional(),
      })
      .strict()
      .optional(),
    limits: z.object({ runDeadlineAt: instant.nullable(), newWorkAllowed: z.boolean() }).strict(),
  })
  .strict();
export type CloudRuntimeBootstrap = z.infer<typeof CloudRuntimeBootstrapSchema>;
export const CloudRuntimeCommandSchema = z
  .object({
    id,
    kind: z.enum(["quiesce", "connection"]),
    allowActiveTasks: z.boolean().optional(),
    bootId: z.string().uuid().optional(),
    // COMPAT(cloud-command-principal): added in v0.1.9, remove after 2027-06-30.
    // Issuer binding for the command ID; older peers omit it and older VMs ignore it.
    principal: id.optional(),
  })
  .strict();
export const CloudRuntimeCommandResultSchema = z
  .object({
    id,
    kind: z.enum(["quiesce", "connection"]),
    ok: z.boolean(),
    bootId: z.string().uuid().optional(),
    // COMPAT(cloud-command-outcome): added in v0.1.9, remove after 2027-06-30.
    // "unknown": the VM cannot prove whether the effect happened; inspect before retrying.
    outcome: z.literal("unknown").optional(),
    offer: HostDirectoryOfferSchema.optional(),
    invitation: OwnerInvitationSchema.optional(),
  })
  .strict();
export const CloudRuntimeHeartbeatSchema = z
  .object({
    bootId: z.string().uuid(),
    sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    observedAt: instant,
    hostId: id,
    healthy: z.boolean(),
    // COMPAT(cloud-checkpoint-import): added in v0.1.10, keep optional through 2027-10-31.
    // Sent only after the control service advertises support, so an older strict
    // control never receives an unknown field.
    importedRevision: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    importedAt: instant.optional(),
    workload: z
      .object({
        activeAgents: count,
        activeTerminals: count,
        activeScripts: count,
        activePreviews: count,
        lastActivityAt: instant,
      })
      .strict(),
    // COMPAT(cloudScheduledWake): added in v0.2.7, keep optional through 2027-12-31.
    // When the next active schedule on this computer is due, so control can start it in time.
    // Sent only after the control service advertises support. No schedule content crosses.
    nextWakeAt: instant.optional(),
    connectionOffer: HostDirectoryOfferSchema.optional(),
    commandResults: z.array(CloudRuntimeCommandResultSchema).max(32).optional(),
  })
  .strict();
export const CloudRuntimeHeartbeatResponseSchema = z
  .object({
    commands: z.array(CloudRuntimeCommandSchema).max(32),
    serverTime: instant,
  })
  .strict();
export type CloudRuntimeCommand = z.infer<typeof CloudRuntimeCommandSchema>;
export type CloudRuntimeCommandResult = z.infer<typeof CloudRuntimeCommandResultSchema>;
export type CloudRuntimeHeartbeat = z.infer<typeof CloudRuntimeHeartbeatSchema>;
