import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import { REVIEWER_AUTHORITY_PUBLIC_KEY } from "./authority.js";

/**
 * v0.2.0 (the compatibility floor) issues and accepts `amble-review-v1.`; a code issued before the rename
 * starts with `amble-review-v1.`. Both are accepted and the current prefix is issued (ADR-0145
 * addendum). The whole presented code is hashed into `codeHash`, so a code issued under either prefix
 * keeps matching its signed policy; the 43-character secret after the prefix is unchanged, so accepting
 * the second prefix does not reduce the search space.
 */
export const REVIEWER_CODE_PREFIX = "amble-review-v1.";
export const REVIEWER_CODE_PREFIXES = [REVIEWER_CODE_PREFIX, "amble-review-v1."] as const;
export function reviewerCodePrefixOf(code: string): string | undefined {
  return REVIEWER_CODE_PREFIXES.find((prefix) => code.startsWith(prefix));
}
export const ReviewerPolicySchema = z
  .object({
    v: z.literal(1),
    policyId: z.string().uuid(),
    serverId: z.string().min(1).max(200),
    daemonPublicKeyB64: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
    codeHash: z.string().regex(/^[a-f0-9]{64}$/),
    label: z.string().trim().min(1).max(80),
    projectIds: z
      .array(z.string().min(1).max(128))
      .min(1)
      .max(64)
      .refine((ids) => new Set(ids).size === ids.length),
    confirmHostExecution: z.literal(true),
  })
  .strict();
export const SignedReviewerPolicySchema = z
  .object({
    policy: ReviewerPolicySchema,
    signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
  })
  .strict();
export type ReviewerPolicy = z.infer<typeof ReviewerPolicySchema>;
export type SignedReviewerPolicy = z.infer<typeof SignedReviewerPolicySchema>;
export interface ReviewerHostIdentity {
  serverId: string;
  daemonPublicKeyB64: string;
}
export type ReviewerVerifier = (raw: unknown, host: ReviewerHostIdentity) => ReviewerPolicy | null;

/** Explicit field order and domain separation; unrelated signed content cannot authorize pairing. */
export function reviewerPolicyMessage(policy: ReviewerPolicy): Buffer {
  const value = ReviewerPolicySchema.parse(policy);
  return Buffer.from(
    JSON.stringify([
      "amble.reviewer-pairing.authorization.v1",
      value.v,
      value.policyId,
      value.serverId,
      value.daemonPublicKeyB64,
      value.codeHash,
      value.label,
      value.projectIds,
      value.confirmHostExecution,
    ]),
  );
}
export function reviewerCodeHash(code: string): string {
  const prefix = reviewerCodePrefixOf(code);
  if (!prefix || !/^[A-Za-z0-9_-]{43}$/.test(code.slice(prefix.length)))
    throw new Error("REVIEWER_PAIRING_DENIED");
  const suffix = code.slice(prefix.length);
  if (Buffer.from(suffix, "base64url").toString("base64url") !== suffix)
    throw new Error("REVIEWER_PAIRING_DENIED");
  return createHash("sha256").update(`amble.reviewer-pairing.code.v1\0${code}`).digest("hex");
}
/** Tests inject independent public keys. Production composition always uses the fixed pin below. */
export function createReviewerVerifier(publicKey: string): ReviewerVerifier {
  const key = createPublicKey(publicKey);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("REVIEWER_PAIRING_DENIED");
  return (raw, host) => {
    try {
      const { policy, signature } = SignedReviewerPolicySchema.parse(raw);
      if (
        policy.serverId !== host.serverId ||
        policy.daemonPublicKeyB64 !== host.daemonPublicKeyB64
      )
        return null;
      const bytes = Buffer.from(signature, "base64");
      if (
        bytes.toString("base64") !== signature ||
        !verify(null, reviewerPolicyMessage(policy), key, bytes)
      )
        return null;
      return policy;
    } catch {
      return null;
    }
  };
}
/** Lazy creation keeps importing this feature free of key parsing or storage side effects. */
export const verifyPinnedReviewerPolicy: ReviewerVerifier = (raw, host) =>
  createReviewerVerifier(REVIEWER_AUTHORITY_PUBLIC_KEY)(raw, host);
