import { randomBytes } from "node:crypto";
import {
  IdentityChallengeRequestSchema,
  IdentityProofSchema,
  type IdentityChallenge,
  type IdentityOperation,
} from "@getpaseo/protocol/client-identity";
import { identityAuthorityDigest, verifyClientIdentity } from "@getpaseo/relay/e2ee";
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
    this.challenge = { ...input, host: this.host, challenge: randomBytes(32).toString("base64") };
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
      !verifyClientIdentity(challenge, proof.data.signature)
    )
      throw new Error("PAIRING_IDENTITY_DENIED");
    return {
      publicKey: challenge.publicKey,
      operation: challenge.operation,
      authorityDigest: challenge.authorityDigest,
      [verified]: true,
    };
  }
}
