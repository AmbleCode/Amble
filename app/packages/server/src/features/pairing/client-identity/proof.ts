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
  ) {}
  issue(raw: unknown, allowed: "owner" | "preview") {
    if (this.used || this.challenge) throw new Error("PAIRING_IDENTITY_DENIED");
    const input = IdentityChallengeRequestSchema.parse(raw);
    if (!input.operation.startsWith(allowed + ".")) throw new Error("PAIRING_IDENTITY_DENIED");
    this.challenge = {
      ...input,
      host: this.host,
      challenge: randomBytes(32).toString("base64"),
      ...(input.secureDesktopKey ? { secureDesktopNonce: randomBytes(32).toString("base64") } : {}),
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

  /** The device key must sign the same descriptor and nonce the identity signed. */
  private verifySecureDesktopPossession(
    challenge: IdentityChallenge,
    proof: SecureDesktopPossession | undefined,
  ): boolean {
    if (!challenge.secureDesktopKey) return proof === undefined;
    if (!challenge.secureDesktopNonce || !proof) return false;
    const data = secureDesktopPossessionMessage({
      host: challenge.host,
      operation: challenge.operation,
      authorityDigest: challenge.authorityDigest,
      nonce: challenge.secureDesktopNonce,
      key: challenge.secureDesktopKey,
    });
    const signature = Buffer.from(proof.signature, "base64");
    try {
      return verifySecureDesktopSignature(challenge.secureDesktopKey, data, signature);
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
