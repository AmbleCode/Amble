import { constants, createPublicKey, randomBytes, verify as cryptoVerify } from "node:crypto";
import {
  IdentityChallengeRequestSchema,
  IdentityProofSchema,
  type IdentityChallenge,
  type IdentityOperation,
} from "@getpaseo/protocol/client-identity";
import type {
  SecureDesktopKeyDescriptor,
  SecureDesktopPossession,
} from "@getpaseo/protocol/secure-desktop";
import {
  identityAuthorityDigest,
  secureDesktopPossessionMessage,
  verifyClientIdentity,
} from "@getpaseo/relay/e2ee";
const verified = Symbol("verified client signing identity");
export interface VerifiedIdentity {
  readonly publicKey: string;
  readonly operation: IdentityOperation;
  readonly authorityDigest: string;
  readonly [verified]: true;
}
export function identityKey(
  identity: VerifiedIdentity,
  operation: IdentityOperation,
  authority: string,
) {
  if (identity?.[verified] !== true) throw new Error("PAIRING_IDENTITY_REQUIRED");
  if (
    identity.operation !== operation ||
    identity.authorityDigest !== identityAuthorityDigest(authority)
  )
    throw new Error("PAIRING_IDENTITY_DENIED");
  return identity.publicKey;
}
/** Each instance belongs to exactly one already authenticated transport channel. */
export class IdentityProofSession {
  private challenge: IdentityChallenge | undefined;
  private expires = 0;
  private used = false;
  constructor(
    private readonly host: string,
    private readonly now: () => number = Date.now,
    private readonly secureDesktop?: {
      workerIdentityPub: string;
      ownerSid: string;
    },
  ) {}
  issue(raw: unknown, allowed: "owner" | "preview") {
    if (this.used || this.challenge) throw new Error("PAIRING_IDENTITY_DENIED");
    const input = IdentityChallengeRequestSchema.parse(raw);
    if (!input.operation.startsWith(allowed + ".")) throw new Error("PAIRING_IDENTITY_DENIED");
    this.challenge = {
      ...input,
      host: this.host,
      challenge: randomBytes(32).toString("base64"),
      ...(input.secureDesktopEnrollment
        ? {
            secureDesktopNonce: randomBytes(32).toString("base64"),
            ...(this.secureDesktop
              ? {
                  secureDesktopWorkerIdentity: this.secureDesktop.workerIdentityPub,
                  secureDesktopOwnerSid: this.secureDesktop.ownerSid,
                }
              : {}),
          }
        : {}),
    };
    this.expires = this.now() + 5000;
    return this.challenge;
  }
  consume(operation: IdentityOperation, authority: string, raw: unknown): VerifiedIdentity {
    const challenge = this.challenge;
    this.challenge = undefined;
    this.used = true;
    const proof = IdentityProofSchema.safeParse(raw);
    if (
      !challenge ||
      this.now() >= this.expires ||
      challenge.operation !== operation ||
      challenge.authorityDigest !== identityAuthorityDigest(authority) ||
      !proof.success ||
      !verifyClientIdentity(challenge, proof.data.signature) ||
      !this.verifySecureDesktopPossession(challenge, proof.data.secureDesktopPossession)
    )
      throw new Error("PAIRING_IDENTITY_DENIED");
    return {
      publicKey: challenge.publicKey,
      operation: challenge.operation,
      authorityDigest: challenge.authorityDigest,
      [verified]: true,
    };
  }

  /** The device key must sign the same enrollment transcript the identity signed. */
  private verifySecureDesktopPossession(
    challenge: IdentityChallenge,
    proof: SecureDesktopPossession | undefined,
  ): boolean {
    if (!challenge.secureDesktopEnrollment) return proof === undefined;
    if (
      !challenge.secureDesktopNonce ||
      !challenge.secureDesktopWorkerIdentity ||
      !challenge.secureDesktopOwnerSid ||
      !proof
    )
      return false;
    const enrollment = challenge.secureDesktopEnrollment;
    const data = secureDesktopPossessionMessage({
      enrollNonce: challenge.secureDesktopNonce,
      workerIdentityPub: challenge.secureDesktopWorkerIdentity,
      keyId: enrollment.key.keyId,
      version: enrollment.key.version,
      algorithm: enrollment.key.algorithm,
      publicKey: enrollment.key.publicKey,
      presence: enrollment.key.presence,
      keyProtection: enrollment.key.keyProtection,
      attestation: enrollment.key.attestation,
      attestationChain: enrollment.key.attestationChain,
      mode: enrollment.mode,
      ownerSid: challenge.secureDesktopOwnerSid,
      label: enrollment.label,
      deviceId: enrollment.deviceId,
    });
    const signature = Buffer.from(proof.signature, "base64");
    try {
      return verifySecureDesktopSignature(enrollment.key, data, signature);
    } catch {
      return false;
    }
  }
}

/** CNG-equivalent verification in Node: P-256 raw point or RSA-PSS SPKI. */
function verifySecureDesktopSignature(
  key: SecureDesktopKeyDescriptor,
  data: Uint8Array,
  signature: Buffer,
): boolean {
  if (key.algorithm === "p256") {
    const point = Buffer.from(key.publicKey, "base64");
    if (point.length !== 65 || point[0] !== 4) return false;
    // SubjectPublicKeyInfo prefix for id-ecPublicKey / prime256v1.
    const prefix = Buffer.from("3059301306072a8648ce3d020106082a8648ce3d030107034200", "hex");
    const publicKey = createPublicKey({
      key: Buffer.concat([prefix, point]),
      format: "der",
      type: "spki",
    });
    return cryptoVerify("sha256", data, { key: publicKey, dsaEncoding: "ieee-p1363" }, signature);
  }
  const publicKey = createPublicKey({
    key: Buffer.from(key.publicKey, "base64"),
    format: "der",
    type: "spki",
  });
  return cryptoVerify(
    "sha256",
    data,
    { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 },
    signature,
  );
}
