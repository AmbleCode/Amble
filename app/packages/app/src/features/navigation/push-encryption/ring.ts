import { z } from "zod";
import { PushEncryptionSchema } from "@getpaseo/protocol/push-encryption";

/** How much of a sealed notification the phone shows. The computer never learns the choice. */
export const PUSH_PREVIEW_LEVELS = ["generic", "names", "full"] as const;

/**
 * The one record the app, the iOS notification extension and the Android receiver read.
 * Its JSON shape is a contract with NotificationSealedPush.swift and NotificationSealedPush.kt.
 */
export const PushKeyRingSchema = z.object({
  v: z.literal(1),
  enabled: z.boolean(),
  preview: z.enum(PUSH_PREVIEW_LEVELS),
  /** By server id. */
  keys: z.record(z.string(), PushEncryptionSchema),
});

export type PushPreviewLevel = (typeof PUSH_PREVIEW_LEVELS)[number];
export type PushKeyRing = z.infer<typeof PushKeyRingSchema>;

export const EMPTY_PUSH_KEY_RING: PushKeyRing = {
  v: 1,
  enabled: false,
  preview: "generic",
  keys: {},
};
