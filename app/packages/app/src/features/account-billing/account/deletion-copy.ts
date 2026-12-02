import type { AccountDeletionPolicy } from "@getpaseo/protocol/account-deletion";

/**
 * Deletion review text derived from the exact policy the service returned. The
 * website's `apps/marketing/account/deletion-copy.ts` carries the same wording.
 *
 * The v0.1.5 service reviews a zero-day policy: no billing or raw purchase
 * references after completion and a one-day terminal receipt. An older service
 * returns positive day counts with its own timing, so its review repeats those
 * counts and promises nothing about when they begin.
 */
export function isZeroDayDeletionPolicy(
  policy: Pick<AccountDeletionPolicy, "billingDays" | "replayDays" | "receiptDays">,
): boolean {
  return policy.billingDays === 0 && policy.replayDays === 0 && policy.receiptDays === 1;
}

function days(value: number): string {
  return value === 1 ? "1 day" : `${value} days`;
}

/** Stripe renewal stops; the service never cancels the paid term or refunds by itself. */
export function deletionStripeText(policy: Pick<AccountDeletionPolicy, "stripeDisposition">) {
  return policy.stripeDisposition === "cancel-renewal"
    ? "Stripe subscriptions are set to stop renewing instead of being cancelled immediately. Refunds are not issued automatically."
    : "Stripe subscriptions will be cancelled immediately. Refunds are not issued automatically.";
}

const FINGERPRINT =
  "It contains no account, computer or contact details, but someone who holds the original purchase identifier could match it to that purchase.";

/** What Amble keeps after deletion, for the exact reviewed policy. */
export function deletionRetentionText(policy: AccountDeletionPolicy): string {
  if (isZeroDayDeletionPolicy(policy)) {
    return `After deletion is verified complete, Amble keeps only two records: a hash of your deletion receipt with its completed status for 24 hours, so this device can confirm the result, and a permanent fingerprint of each app-store purchase source (the store and a SHA-256 hash of its purchase identifier), used only to stop an old purchase being claimed by another account. ${FINGERPRINT}`;
  }
  const kept = `purchase references for ${days(policy.replayDays)} and deletion status receipts for ${days(policy.receiptDays)}`;
  const listed =
    policy.billingDays === 0
      ? `keeps no billing references. It keeps ${kept}`
      : `keeps billing references for ${days(policy.billingDays)}, ${kept}`;
  return `This service's deletion policy ${listed}. A fingerprint of each app-store purchase source is kept permanently so an old purchase cannot be claimed by another account. ${FINGERPRINT}`;
}

/**
 * When the v0.1.5 service marks deletion complete. Only shown for a zero-day
 * review: an older service completes under its own rules.
 */
export const DELETION_COMPLETION_TEXT =
  "Deletion is complete once Amble has verified that your account data and Amble-managed backups are removed and has sent deletion requests to the service providers that processed your account data. Those providers act on requests under their own processes. Payment providers (Stripe, Apple and Google) may keep payment and purchase history as the law and their own policies require.";

/** A request stays pending while backups and provider requests are checked; no new phase. */
export const DELETION_PROCESSING_TEXT =
  "It can stay at this step while Amble checks backups and sends deletion requests to service providers.";

/**
 * The extra pending explanation, only for a policy reviewed in this session that is
 * exactly the zero-day policy. A status phase alone does not reveal the service's
 * policy, and an older service's worker has no backup or processor-request review.
 */
export function deletionPendingText(reviewedPolicy: AccountDeletionPolicy | null): string | null {
  return reviewedPolicy && isZeroDayDeletionPolicy(reviewedPolicy)
    ? DELETION_PROCESSING_TEXT
    : null;
}
