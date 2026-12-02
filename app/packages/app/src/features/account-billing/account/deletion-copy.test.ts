import { describe, expect, it } from "vitest";
import type { AccountDeletionPolicy } from "@getpaseo/protocol/account-deletion";
import {
  DELETION_COMPLETION_TEXT,
  DELETION_PROCESSING_TEXT,
  deletionPendingText,
  deletionRetentionText,
  deletionStripeText,
  isZeroDayDeletionPolicy,
} from "./deletion-copy";

const zeroDay: AccountDeletionPolicy = {
  version: "v015",
  stripeDisposition: "cancel-renewal",
  replayDenial: "permanent-source-digest",
  billingDays: 0,
  replayDays: 0,
  receiptDays: 1,
  backupNotice: "Fixture notice.",
};

/** Claims no surface may make; see the owner's approved deletion contract. */
const FORBIDDEN = [
  /no (personal )?data (is )?retained/i,
  /anonymous/i,
  /erased by (each|all|every) provider/i,
  /customer (record )?(is )?deleted/i,
  /refund(ed)? (will be|is) issued/i,
  /Amble cancels? (your )?(Apple|Google|store)/i,
];

function expectTruthful(text: string) {
  for (const pattern of FORBIDDEN) expect(text).not.toMatch(pattern);
}

describe("deletion disclosure copy", () => {
  it("recognizes only the exact v0.1.5 zero-day policy", () => {
    expect(isZeroDayDeletionPolicy(zeroDay)).toBe(true);
    expect(isZeroDayDeletionPolicy({ ...zeroDay, replayDays: 1 })).toBe(false);
    expect(isZeroDayDeletionPolicy({ ...zeroDay, receiptDays: 2 })).toBe(false);
    expect(isZeroDayDeletionPolicy({ ...zeroDay, billingDays: 1 })).toBe(false);
  });

  it("names both approved records for a zero-day policy, timed from verified completion", () => {
    const text = deletionRetentionText(zeroDay);
    expect(text).toContain("After deletion is verified complete");
    expect(text).toContain("only two records");
    expect(text).toContain("for 24 hours");
    expect(text).toContain("the store and a SHA-256 hash of its purchase identifier");
    expect(text).toContain("could match it to that purchase");
    expect(text).not.toMatch(/\bdays?\b/);
    expectTruthful(text);
  });

  it("repeats an older service's positive-day policy without the v0.1.5 timing", () => {
    const text = deletionRetentionText({ ...zeroDay, replayDays: 1 });
    expect(text).toContain(
      "keeps no billing references. It keeps purchase references for 1 day and deletion status receipts for 1 day.",
    );
    expect(text).not.toContain("verified complete");
    expect(text).not.toContain("24 hours");
    expect(text).toContain("could match it to that purchase");
    expectTruthful(text);
    expect(
      deletionRetentionText({ ...zeroDay, billingDays: 30, replayDays: 90, receiptDays: 7 }),
    ).toContain("keeps billing references for 30 days, purchase references for 90 days");
  });

  it("keeps the paid Stripe term and makes no refund or deletion promise", () => {
    const renewal = deletionStripeText(zeroDay);
    expect(renewal).toContain("stop renewing instead of being cancelled immediately");
    expect(renewal).toContain("Refunds are not issued automatically");
    expectTruthful(renewal);
    // An older queued job may still carry the immediate disposition; say so plainly.
    expect(deletionStripeText({ stripeDisposition: "cancel-now" })).toContain(
      "cancelled immediately",
    );
  });

  it("defines completion by Amble's cleanup and sent requests, not provider erasure", () => {
    expect(DELETION_COMPLETION_TEXT).toContain("Amble-managed backups are removed");
    expect(DELETION_COMPLETION_TEXT).toContain("has sent deletion requests");
    expect(DELETION_COMPLETION_TEXT).toContain("under their own processes");
    expect(DELETION_COMPLETION_TEXT).toContain("may keep payment and purchase history");
    expectTruthful(DELETION_COMPLETION_TEXT);
    expect(DELETION_PROCESSING_TEXT).toContain("can stay at this step");
  });

  it("explains pending review only for a reviewed exact zero-day policy", () => {
    expect(deletionPendingText(zeroDay)).toBe(DELETION_PROCESSING_TEXT);
    expect(deletionPendingText({ ...zeroDay, replayDays: 1 })).toBeNull();
    expect(deletionPendingText(null)).toBeNull();
  });
});
