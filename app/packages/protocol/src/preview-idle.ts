import { z } from "zod";

/** Zero means Never; these are the choices offered in Settings > Performance. */
export const PREVIEW_IDLE_MINUTES = [5, 10, 15, 20, 25, 30, 45, 60, 120, 180, 240, 300, 0] as const;
export const PreviewIdleMinutesSchema = z.union(
  PREVIEW_IDLE_MINUTES.map((value) => z.literal(value)),
);
export const PreviewIdleSettingsSchema = z
  .object({
    localMinutes: PreviewIdleMinutesSchema,
    relayMinutes: PreviewIdleMinutesSchema,
  })
  .strict();
export type PreviewIdleSettings = z.infer<typeof PreviewIdleSettingsSchema>;
export const DEFAULT_PREVIEW_IDLE_SETTINGS: Readonly<PreviewIdleSettings> = {
  localMinutes: 120,
  relayMinutes: 30,
};

export const PreviewLeaseSchema = z.object({
  token: z.string().min(1).max(2048),
  expiresAt: z.number().finite(),
  renewable: z.literal(true).optional(),
  idleSettings: PreviewIdleSettingsSchema.optional(),
});
export const PreviewLeaseStatusSchema = z
  .object({
    active: z.literal(true),
    expiresAt: z.number().finite().optional(),
    idleSettings: PreviewIdleSettingsSchema.optional(),
    idleDeadlineAt: z.number().finite().optional(),
    appRunning: z.boolean().optional(),
    idleStopFailed: z.boolean().optional(),
  })
  .strict();

export function previewIdleTimeoutMs(
  route: "local" | "relay" | "unknown" | null,
  settings: Readonly<PreviewIdleSettings> = DEFAULT_PREVIEW_IDLE_SETTINGS,
): number | null {
  const minutes = route === "relay" ? settings.relayMinutes : settings.localMinutes;
  return minutes === 0 ? null : minutes * 60_000;
}
