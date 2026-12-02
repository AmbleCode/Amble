import { expect, test } from "vitest";
import { AccountDeletionRequestSchema, AccountDeletionResultSchema } from "./account-deletion.js";

test("deletion IPC cannot select another account or expose a receipt capability", () => {
  const request = { action: "request", confirm: true, policyVersion: "v1" };
  expect(AccountDeletionRequestSchema.parse(request)).toEqual(request);
  for (const extra of [
    { userId: "other-account" },
    { receipt: "private-capability" },
    { confirm: false },
  ])
    expect(AccountDeletionRequestSchema.safeParse({ ...request, ...extra }).success).toBe(false);
  expect(AccountDeletionRequestSchema.safeParse({ action: "process" }).success).toBe(false);
});

test("deletion review must disclose supported retention and subscription effects", () => {
  const policy = {
    version: "v1",
    stripeDisposition: "cancel-renewal",
    replayDenial: "permanent-source-digest",
    billingDays: 30,
    replayDays: 30,
    receiptDays: 7,
    backupNotice: "Backup retention is disclosed here.",
  };
  const review = {
    phase: "review",
    policy,
    hostCount: 2,
    stripeSubscriptions: 1,
    externalStores: ["google"],
    billingWaitUntil: "2026-09-12T20:00:00+00:00",
  };
  expect(AccountDeletionResultSchema.parse(review)).toEqual(review);
  // New policy has no raw-reference retention after completion. Older service
  // reviews may still advertise a positive pending hold, so accept both.
  expect(
    AccountDeletionResultSchema.parse({
      ...review,
      policy: { ...policy, billingDays: 0, replayDays: 0, receiptDays: 1 },
    }).policy,
  ).toMatchObject({ billingDays: 0, replayDays: 0, receiptDays: 1 });
  for (const extra of [
    { replayDenial: undefined },
    { stripeDisposition: "unchanged" },
    { receiptDays: 0 },
    { billingDays: Infinity },
    { backupNotice: "Unexpected\ncontrol" },
  ])
    expect(
      AccountDeletionResultSchema.safeParse({ ...review, policy: { ...policy, ...extra } }).success,
    ).toBe(false);
  for (const extra of [
    { billingWaitUntil: "sometime" },
    { externalStores: ["google", "google"] },
    { receipt: "secret" },
  ])
    expect(AccountDeletionResultSchema.safeParse({ ...review, ...extra }).success).toBe(false);
});

test("deletion progress carries no identity or secret and accepts only known phases", () => {
  for (const phase of ["none", "requested", "processing", "completed"])
    expect(AccountDeletionResultSchema.parse({ phase })).toEqual({ phase });
  for (const value of [
    { phase: "deleted" },
    { phase: "completed", userId: "other" },
    { phase: "requested", receipt: "secret" },
    { phase: "processing", code: "UNTRUSTED_CODE" },
  ])
    expect(AccountDeletionResultSchema.safeParse(value).success).toBe(false);
});
