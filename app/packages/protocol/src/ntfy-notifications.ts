import { z } from "zod";

const NtfyAuthUpdateSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("keep") }).strict(),
  z.object({ action: z.literal("clear") }).strict(),
  z
    .object({
      action: z.literal("replace"),
      token: z
        .string()
        .min(1)
        .max(4096)
        .regex(/^[\x21-\x7e]+$/),
    })
    .strict(),
]);

export const NtfySettingsUpdateSchema = z
  .object({
    enabled: z.boolean(),
    serverUrl: z.string().max(2048),
    topic: z.string().max(64),
    payloadScope: z.enum(["status-only", "summary"]),
    auth: NtfyAuthUpdateSchema,
  })
  .strict();

/** The host retains the token; clients can only learn whether one is saved. */
export const NtfySettingsSnapshotSchema = z
  .object({
    enabled: z.boolean(),
    serverUrl: z.string().max(2048),
    topic: z.string().max(64),
    payloadScope: z.enum(["status-only", "summary"]),
    hasAuthToken: z.boolean(),
    revision: z.string().max(160),
  })
  .strict();

export const NtfySettingsGetRequestSchema = z
  .object({
    type: z.literal("notifications.ntfy.get.request"),
    requestId: z.string().min(1).max(256),
  })
  .strict();

export const NtfySettingsUpdateRequestSchema = z
  .object({
    type: z.literal("notifications.ntfy.update.request"),
    requestId: z.string().min(1).max(256),
    settings: NtfySettingsUpdateSchema,
  })
  .strict();

export const NtfySettingsGetResponseSchema = z.object({
  type: z.literal("notifications.ntfy.get.response"),
  payload: z.object({ requestId: z.string(), settings: NtfySettingsSnapshotSchema }),
});

export const NtfySettingsUpdateResponseSchema = z.object({
  type: z.literal("notifications.ntfy.update.response"),
  payload: z.object({ requestId: z.string(), settings: NtfySettingsSnapshotSchema }),
});

export type NtfySettingsUpdate = z.infer<typeof NtfySettingsUpdateSchema>;
export type NtfySettingsSnapshot = z.infer<typeof NtfySettingsSnapshotSchema>;
