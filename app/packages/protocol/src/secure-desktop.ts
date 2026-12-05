import { z } from "zod";

/**
 * Owner secure-desktop keys (ADR "Owner secure-input channel").
 *
 * A secure-desktop key is separate from the pairing identity: it exists only to
 * prove that a human owner approved one Windows administrator prompt. The
 * descriptor is public metadata. The private key never leaves the platform
 * keystore, and only a key whose every use requires a biometric gesture may
 * enroll for control.
 *
 * Hardware and presence are claims until attestation is verified. The schema
 * records what the device asserts and, where the platform can prove it, a
 * bounded attestation kind and chain. The worker verifies the chain in slice 4;
 * the elevated enrollment compares fingerprints with the owner.
 */

const KEY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * P-256 is the default because Secure Enclave and Android hardware keystores
 * hold it. Windows Hello's KeyCredentialManager creates RSA-2048 keys, so an
 * RSA-PSS descriptor is accepted for that platform and verified with CNG.
 */
export const SecureDesktopAlgorithmSchema = z.enum(["p256", "rsa-pss-2048"]);
export type SecureDesktopAlgorithm = z.infer<typeof SecureDesktopAlgorithmSchema>;

/**
 * `per-use-biometric` means the platform requires a biometric gesture for every
 * signature (Android `setUserAuthenticationParameters(0, BIOMETRIC_STRONG)` on
 * a per-use `CryptoObject`, iOS `.privateKeyUsage` + `.biometryCurrentSet`).
 * A Windows Hello PIN is not a presence gesture an agent cannot type; it is
 * classified as `none`.
 */
export const SecureDesktopPresenceSchema = z.enum(["per-use-biometric", "windows-hello", "none"]);
export type SecureDesktopPresence = z.infer<typeof SecureDesktopPresenceSchema>;

export const SecureDesktopKeyProtectionSchema = z.enum(["platform-keystore", "software"]);
export type SecureDesktopKeyProtection = z.infer<typeof SecureDesktopKeyProtectionSchema>;

/** What the device can prove, not what it claims. `none` is honest, not trusted. */
export const SecureDesktopAttestationSchema = z.enum(["none", "android-key", "tpm"]);
export type SecureDesktopAttestation = z.infer<typeof SecureDesktopAttestationSchema>;

const P256_PUBLIC_KEY = /^B[A-P][A-Za-z0-9+/]{85}=$/;
const BOUNDED_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export const SecureDesktopPublicKeySchema = z
  .string()
  .min(44)
  .max(1400)
  .refine(
    (value) => BOUNDED_BASE64.test(value) && value.length % 4 === 0,
    "public key must be bounded base64",
  );

export const SecureDesktopKeyDescriptorSchema = z
  .object({
    version: z.literal(1),
    /** Host-generated, lowercase UUID; also the protected registry key name. */
    keyId: z.string().regex(KEY_ID),
    algorithm: SecureDesktopAlgorithmSchema,
    publicKey: SecureDesktopPublicKeySchema,
    presence: SecureDesktopPresenceSchema,
    keyProtection: SecureDesktopKeyProtectionSchema,
    attestation: SecureDesktopAttestationSchema,
    /** Bounded certificate chain for `android-key` or `tpm`; absent for none. */
    attestationChain: z.array(z.string().min(1).max(8192)).max(4).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.algorithm === "p256" && !P256_PUBLIC_KEY.test(value.publicKey))
      context.addIssue({
        code: "custom",
        path: ["publicKey"],
        message: "a P-256 key is one uncompressed point",
      });
    if (value.attestation === "none" && value.attestationChain)
      context.addIssue({
        code: "custom",
        path: ["attestationChain"],
        message: "no attestation kind has no chain",
      });
    if (value.attestation !== "none" && !value.attestationChain?.length)
      context.addIssue({
        code: "custom",
        path: ["attestationChain"],
        message: "an attested key needs its chain",
      });
  });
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

/**
 * Detached proof of possession by the device key over the enrollment context.
 * P-256 signatures travel as IEEE P1363 raw `r || s` (64 bytes); native
 * providers that emit DER must convert before sending.
 */
export const SecureDesktopPossessionSignatureSchema = z
  .string()
  .min(64)
  .max(1024)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/);
export const SecureDesktopPossessionSchema = z
  .object({ signature: SecureDesktopPossessionSignatureSchema })
  .strict();
export type SecureDesktopPossession = z.infer<typeof SecureDesktopPossessionSchema>;

/**
 * The one canonical possession transcript. It is a JSON array of fixed
 * positions, so a label or path containing a delimiter cannot shift a field
 * boundary. Every producer and verifier must use this function.
 */
export function secureDesktopEnrollmentTranscript(input: {
  enrollNonce: string;
  workerIdentityPub: string;
  keyId: string;
  version: 1;
  algorithm: SecureDesktopAlgorithm;
  publicKey: string;
  presence: SecureDesktopPresence;
  keyProtection: SecureDesktopKeyProtection;
  attestation: SecureDesktopAttestation | undefined;
  attestationChain: string[] | undefined;
  mode: SecureDesktopEnrollmentMode;
  ownerSid: string;
  label: string;
  deviceId: string;
}): Uint8Array {
  return Uint8Array.from(
    new TextEncoder().encode(
      JSON.stringify([
        "amble.secure-desktop.enrollment.v3",
        input.enrollNonce,
        input.workerIdentityPub,
        input.keyId,
        input.version,
        input.algorithm,
        input.publicKey,
        input.presence,
        input.keyProtection,
        input.attestation,
        input.attestationChain ?? [],
        input.mode,
        input.ownerSid,
        input.label,
        input.deviceId,
      ]),
    ),
  );
}

/** `control` is the only mode that may drive a prompt; view-only may not. */
export function allowsSecureDesktopControl(mode: SecureDesktopEnrollmentMode): boolean {
  return mode === "control";
}

/** True only when the descriptor can be trusted as hardware-backed today. */
export function isAttestedKey(key: SecureDesktopKeyDescriptor): boolean {
  return key.attestation !== "none" && key.keyProtection === "platform-keystore";
}

/**
 * Descends a requested mode to what the key can actually prove. Control needs a
 * platform keystore plus a presence gesture that an agent on the viewer cannot
 * type. Anything else is view-only; v1 refuses view-only enrollment entirely,
 * so callers treat a downgrade as a refusal.
 */
/**
 * The strength actually used for an approval, recorded on the host and in the
 * audit event. It does not gate control: a paired device with permission may
 * approve at any of these strengths.
 */
export const SecureDesktopProofStrengthSchema = z.enum([
  "biometric",
  "windows-hello",
  "device-certificate",
]);
export type SecureDesktopProofStrength = z.infer<typeof SecureDesktopProofStrengthSchema>;

/** What the descriptor says the device used; the approval record repeats it. */
export function secureDesktopProofStrength(
  key: SecureDesktopKeyDescriptor,
): SecureDesktopProofStrength {
  if (key.presence === "per-use-biometric") return "biometric";
  if (key.presence === "windows-hello") return "windows-hello";
  return "device-certificate";
}

/**
 * The enrollment record requests a permission; the HKLM permission store is
 * authoritative and may grant less. Key claims are recorded, not checked here.
 */
export function resolveSecureDesktopEnrollmentMode(
  requested: SecureDesktopEnrollmentMode,
  _key: SecureDesktopKeyDescriptor,
): { mode: SecureDesktopEnrollmentMode } {
  return { mode: requested };
}
