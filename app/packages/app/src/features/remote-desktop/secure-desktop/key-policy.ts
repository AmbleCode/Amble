import {
  resolveSecureDesktopEnrollmentMode,
  SecureDesktopKeyDescriptorSchema,
  type SecureDesktopEnrollmentMode,
  type SecureDesktopKeyDescriptor,
  type SecureDesktopPresence,
} from "@getpaseo/protocol/secure-desktop";

/**
 * Enrollment policy for an owner secure-desktop key (ADR draft, section 4).
 *
 * The policy is deliberately pessimistic: a key that is exportable is refused,
 * and a key that is not both hardware-backed and presence-gated can only be
 * enrolled for view. Control always requires a fresh human gesture, so a
 * software key that happens to be stored safely is still not enough.
 */

export const SECURE_DESKTOP_KEY_EXPORTABLE = "SECURE_DESKTOP_KEY_EXPORTABLE";
export const SECURE_DESKTOP_KEY_INVALID = "SECURE_DESKTOP_KEY_INVALID";
export const SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE = "SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE";
export const SECURE_DESKTOP_KEY_CREATION_FAILED = "SECURE_DESKTOP_KEY_CREATION_FAILED";

export type SecureDesktopKeyRefusal =
  | typeof SECURE_DESKTOP_KEY_EXPORTABLE
  | typeof SECURE_DESKTOP_KEY_INVALID
  | typeof SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE
  | typeof SECURE_DESKTOP_KEY_CREATION_FAILED;

/** Why a requested control enrollment became view-only. */
export type SecureDesktopEnrollmentDowngrade = "no-presence" | "software-key";

export interface SecureDesktopKeyCandidate {
  /** Stable UUID for this enrollment record. */
  keyId: string;
  /** Standard base64 of a 32-byte Ed25519 public key. */
  publicKey: string;
  presence: SecureDesktopPresence;
  /** True only when the private half cannot be read from the platform keystore. */
  hardwareBacked: boolean;
  /** Must be false; an exportable key is never enrolled. */
  exportable: boolean;
}

export type SecureDesktopEnrollmentPlan =
  | {
      status: "enrolled";
      mode: SecureDesktopEnrollmentMode;
      descriptor: SecureDesktopKeyDescriptor;
      downgraded?: SecureDesktopEnrollmentDowngrade;
    }
  | { status: "refused"; code: SecureDesktopKeyRefusal };

/** A platform provider creates one non-exportable, presence-gated key. */
export interface SecureDesktopKeyProvider {
  create(): Promise<SecureDesktopKeyCandidate>;
}

export function planSecureDesktopEnrollment(
  requested: SecureDesktopEnrollmentMode,
  candidate: SecureDesktopKeyCandidate,
): SecureDesktopEnrollmentPlan {
  // An exportable private key can be copied off the device, so it can never
  // prove that a human is present on this specific device.
  if (candidate.exportable) return { status: "refused", code: SECURE_DESKTOP_KEY_EXPORTABLE };
  const descriptor = SecureDesktopKeyDescriptorSchema.safeParse({
    version: 1,
    keyId: candidate.keyId,
    algorithm: "ed25519",
    publicKey: candidate.publicKey,
    presence: candidate.presence,
    hardwareBacked: candidate.hardwareBacked,
  });
  if (!descriptor.success) return { status: "refused", code: SECURE_DESKTOP_KEY_INVALID };
  const resolved = resolveSecureDesktopEnrollmentMode(requested, descriptor.data);
  return {
    status: "enrolled",
    mode: resolved.mode,
    descriptor: descriptor.data,
    ...(resolved.downgraded ? { downgraded: resolved.downgraded } : {}),
  };
}

export type SecureDesktopKeyCreation =
  | { status: "created"; plan: SecureDesktopEnrollmentPlan }
  | { status: "unavailable"; code: SecureDesktopKeyRefusal };

/**
 * Creates and plans one device key through an injected platform provider.
 *
 * There is no provider on a platform without an approved presence-gated
 * keystore path. That is reported honestly instead of falling back to a
 * software key that could never authorize a prompt.
 */
export async function createSecureDesktopKey(
  provider: SecureDesktopKeyProvider | undefined,
  requested: SecureDesktopEnrollmentMode,
): Promise<SecureDesktopKeyCreation> {
  if (!provider) return { status: "unavailable", code: SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE };
  try {
    return {
      status: "created",
      plan: planSecureDesktopEnrollment(requested, await provider.create()),
    };
  } catch {
    return { status: "unavailable", code: SECURE_DESKTOP_KEY_CREATION_FAILED };
  }
}
