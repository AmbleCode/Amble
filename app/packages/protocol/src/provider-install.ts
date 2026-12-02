import { z } from "zod";

export const ProviderInstallIdSchema = z.enum([
  "codex",
  "claude",
  "opencode",
  "copilot",
  "pi",
  "omp",
]);
const requestId = z.string().min(1).max(200);
export const ProviderInstallStatusRequestSchema = z
  .object({
    type: z.literal("provider.install.status.request"),
    requestId,
    includeUpdates: z.boolean().optional(),
  })
  .strict();
export const ProviderInstallStartRequestSchema = z
  .object({
    type: z.literal("provider.install.start.request"),
    requestId,
    providerId: ProviderInstallIdSchema,
    update: z.boolean().optional(),
    // COMPAT(providerInstallConsent): sent only to hosts that advertise
    // `providerInstallConsent`. Absent means an older client: the host never pauses for a
    // consent that client cannot send and keeps the previous behavior.
    consentCapable: z.boolean().optional(),
  })
  .strict();
export const ProviderInstallConsentRequestSchema = z
  .object({
    type: z.literal("provider.install.consent.request"),
    requestId,
    providerId: ProviderInstallIdSchema,
    decision: z.enum(["allow", "deny"]),
  })
  .strict();
export const ProviderInstallCancelRequestSchema = z
  .object({
    type: z.literal("provider.install.cancel.request"),
    requestId,
    providerId: ProviderInstallIdSchema,
  })
  .strict();
export const ProviderInstallSnapshotSchema = z.object({
  recipes: z
    .array(
      z.object({
        id: ProviderInstallIdSchema,
        label: z.string().max(80),
        version: z.string().max(80),
        installedVersion: z.string().max(80).nullable().optional(),
        source: z.enum(["managed", "system", "custom", "missing"]).optional(),
        updateAvailable: z.boolean().optional(),
      }),
    )
    .max(6),
  job: z
    .object({
      providerId: ProviderInstallIdSchema,
      serverId: z.string().min(1).max(200),
      phase: z.enum(["installing", "activating", "installed", "cancelled", "error"]),
      message: z.string().max(160),
      code: z.string().max(64).nullable(),
      // Additive and only sent for consent-capable clients; older clients ignore them.
      runtime: z
        .object({
          source: z.enum(["checking", "system", "private", "missing", "too-old", "unusable"]),
          nodeVersion: z.string().max(40).nullable().optional(),
          npmVersion: z.string().max(40).nullable().optional(),
          path: z.string().max(600).nullable().optional(),
        })
        .optional(),
      consent: z
        .object({ kind: z.literal("node-install"), secondsLeft: z.number().int().min(0).max(3600) })
        .optional(),
    })
    .nullable(),
});
export type ProviderInstallSnapshot = z.infer<typeof ProviderInstallSnapshotSchema>;
export const ProviderInstallStatusResponseSchema = z.object({
  type: z.literal("provider.install.status.response"),
  payload: ProviderInstallSnapshotSchema.extend({ requestId }),
});
export const ProviderInstallStartResponseSchema = z.object({
  type: z.literal("provider.install.start.response"),
  payload: ProviderInstallSnapshotSchema.extend({ requestId }),
});
export const ProviderInstallCancelResponseSchema = z.object({
  type: z.literal("provider.install.cancel.response"),
  payload: ProviderInstallSnapshotSchema.extend({ requestId }),
});
export const ProviderInstallConsentResponseSchema = z.object({
  type: z.literal("provider.install.consent.response"),
  payload: ProviderInstallSnapshotSchema.extend({ requestId }),
});
