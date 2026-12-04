import { z } from "zod";

/**
 * Owner secure-desktop keys (ADR draft "Owner secure-input channel").
 *
 * A secure-desktop key is deliberately separate from the pairing identity: it
 * exists only to prove a human owner approved one Windows administrator prompt.
 * The descriptor is public metadata. The private key never leaves the platform
 * keystore, and a device that cannot gate every use on a presence gesture may
 * enroll for view only.
 */

/** 32-byte Ed25519 public key, standard base64 with one padding character. */
export const SecureDesktopPublicKeySchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/);

export const SecureDesktopPresenceSchema = z.enum(["biometric", "windows-hello", "none"]);
export type SecureDesktopPresence = z.infer<typeof SecureDesktopPresenceSchema>;

export const SecureDesktopKeyDescriptorSchema = z
  .object({
    version: z.literal(1),
    /** Stable id of this enrollment; also the protected registry key name. */
    keyId: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
    algorithm: z.literal("ed25519"),
    publicKey: SecureDesktopPublicKeySchema,
    presence: SecureDesktopPresenceSchema,
    /** True only for a platform keystore key whose private half cannot be read. */
    hardwareBacked: z.boolean(),
  })
  .strict();
export type SecureDesktopKeyDescriptor = z.infer<typeof SecureDesktopKeyDescriptorSchema>;

export const SecureDesktopEnrollmentModeSchema = z.enum(["control", "view"]);
export type SecureDesktopEnrollmentMode = z.infer<typeof SecureDesktopEnrollmentModeSchema>;

export const SecureDesktopEnrollmentSchema = z
  .object({
    deviceId: z.string().min(1).max(200),
    label: z.string().min(1).max(80),
    mode: SecureDesktopEnrollmentModeSchema,
    key: SecureDesktopKeyDescriptorSchema,
  })
  .strict();
export type SecureDesktopEnrollment = z.infer<typeof SecureDesktopEnrollmentSchema>;

/** `control` is the only mode that may drive a prompt; view-only may not. */
export function allowsSecureDesktopControl(mode: SecureDesktopEnrollmentMode): boolean {
  return mode === "control";
}

/**
 * Descends a requested mode to what the key can actually prove. Control needs
 * both a hardware-backed key and a presence gesture; anything else is view-only.
 * The caller decides whether a downgrade is acceptable or a refusal.
 */
export function resolveSecureDesktopEnrollmentMode(
  requested: SecureDesktopEnrollmentMode,
  key: SecureDesktopKeyDescriptor,
): {
  mode: SecureDesktopEnrollmentMode;
  downgraded?: "no-presence" | "software-key";
} {
  if (requested === "view") return { mode: "view" };
  if (key.presence === "none") return { mode: "view", downgraded: "no-presence" };
  if (!key.hardwareBacked) return { mode: "view", downgraded: "software-key" };
  return { mode: "control" };
}
