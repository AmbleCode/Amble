import {
  resolveSecureDesktopEnrollmentMode,
  SecureDesktopKeyDescriptorSchema,
  type SecureDesktopAlgorithm,
  type SecureDesktopAttestation,
  type SecureDesktopEnrollmentMode,
  type SecureDesktopKeyDescriptor,
  type SecureDesktopKeyProtection,
  type SecureDesktopPresence,
} from "@getpaseo/protocol/secure-desktop";

/**
 * Enrollment policy for an owner secure-desktop key (ADR, section 4).
 *
 * The policy is deliberately pessimistic: an exportable key is refused, and a
 * key that is not a platform keystore with a per-use biometric gesture can only
 * be view-only. v1 refuses view-only enrollment, so a downgrade is a refusal.
 * Hardware and presence are claims here; attestation is verified in slice 4.
 */

export const SECURE_DESKTOP_KEY_EXPORTABLE = "SECURE_DESKTOP_KEY_EXPORTABLE";
export const SECURE_DESKTOP_KEY_INVALID = "SECURE_DESKTOP_KEY_INVALID";
export const SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE = "SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE";
export const SECURE_DESKTOP_KEY_CREATION_FAILED = "SECURE_DESKTOP_KEY_CREATION_FAILED";
export const SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE = "SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE";

export type SecureDesktopKeyRefusal =
  | typeof SECURE_DESKTOP_KEY_EXPORTABLE
  | typeof SECURE_DESKTOP_KEY_INVALID
  | typeof SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE
  | typeof SECURE_DESKTOP_KEY_CREATION_FAILED
  | typeof SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE;

/** Why a requested control enrollment could not be control. */
export type SecureDesktopEnrollmentDowngrade = "no-presence" | "software-key" | "no-attestation";

export interface SecureDesktopKeyCandidate {
  /** Host-generated in the real ceremony; a provider may supply it in tests. */
  keyId: string;
  algorithm: SecureDesktopAlgorithm;
  /** P-256 uncompressed point (65 bytes) or a bounded RSA-PSS SPKI. */
  publicKey: string;
  presence: SecureDesktopPresence;
  keyProtection: SecureDesktopKeyProtection;
  attestation: SecureDesktopAttestation;
  attestationChain?: string[];
  /** Must be false; an exportable key is never enrolled. */
  exportable: boolean;
}

export type SecureDesktopEnrollmentPlan =
  | {
      status: "enrolled";
      mode: SecureDesktopEnrollmentMode;
      descriptor: SecureDesktopKeyDescriptor;
    }
  | { status: "refused"; code: SecureDesktopKeyRefusal };

/** A platform provider creates one non-exportable, presence-gated key. */
export interface SecureDesktopKeyProvider {
  /** The host chooses the registry key name; the provider must not invent one. */
  create(keyId: string): Promise<SecureDesktopKeyCandidate>;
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
    algorithm: candidate.algorithm,
    publicKey: candidate.publicKey,
    presence: candidate.presence,
    keyProtection: candidate.keyProtection,
    attestation: candidate.attestation,
    ...(candidate.attestationChain ? { attestationChain: candidate.attestationChain } : {}),
  });
  if (!descriptor.success) return { status: "refused", code: SECURE_DESKTOP_KEY_INVALID };
  const resolved = resolveSecureDesktopEnrollmentMode(requested, descriptor.data);
  if (resolved.mode !== "control")
    return { status: "refused", code: SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE };
  return { status: "enrolled", mode: "control", descriptor: descriptor.data };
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
  keyId: string,
): Promise<SecureDesktopKeyCreation> {
  if (!provider) return { status: "unavailable", code: SECURE_DESKTOP_KEY_PROVIDER_UNAVAILABLE };
  try {
    return {
      status: "created",
      plan: planSecureDesktopEnrollment(requested, await provider.create(keyId)),
    };
  } catch {
    return { status: "unavailable", code: SECURE_DESKTOP_KEY_CREATION_FAILED };
  }
}
