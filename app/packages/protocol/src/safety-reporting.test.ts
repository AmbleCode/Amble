import { expect, test } from "vitest";
import {
  SAFETY_REPORT_RECIPIENT_ROLE,
  SafetyReportRequestSchema,
  SafetyReportResultSchema,
} from "./safety-reporting.js";

const submission = {
  action: "submit",
  requestId: "f030ed5a-ff4d-4e3e-aa48-3cc5a550e32c",
  policyVersion: "v1",
  scope: "response",
  reason: "privacy",
  excerpt: "Selected text\nwith a second line.",
  comment: "",
  contact: "",
  consent: true,
};

test("reports require explicit consent, bounded reviewed text and no authority fields", () => {
  expect(SafetyReportRequestSchema.parse(submission)).toEqual(submission);
  for (const extra of [
    { consent: false },
    { consent: undefined },
    { excerpt: " ", comment: "\t" },
    { excerpt: "x".repeat(8001) },
    { comment: "x".repeat(2001) },
    { excerpt: "hidden\u0000text" },
    { comment: "control\u007f" },
    { contact: "not-an-email" },
    { userId: "another-user" },
    { accessToken: "secret" },
    { conversation: [] },
    { requestId: "free-form" },
    { scope: "workspace" },
    { reason: "unrecognized" },
  ])
    expect(SafetyReportRequestSchema.safeParse({ ...submission, ...extra }).success).toBe(false);
  expect(
    SafetyReportRequestSchema.parse({
      ...submission,
      excerpt: "",
      comment: "App concern",
      scope: "application",
    }),
  ).toMatchObject({ scope: "application" });
});

test("an app accepts the recipient named by a receiver from before the role name", () => {
  const policy = {
    version: "v1",
    recipient: "An earlier recipient",
    contact: "support@lyrestudio.net",
    retentionDays: 30,
    backupNotice: "Backup retention disclosure.",
  };
  expect(SafetyReportResultSchema.parse({ phase: "policy", policy })).toEqual({
    phase: "policy",
    policy,
  });
});

test("report policy binds recipient and retention, receipts contain no read capability", () => {
  const policy = {
    version: "v1",
    recipient: SAFETY_REPORT_RECIPIENT_ROLE,
    contact: "support@lyrestudio.net",
    retentionDays: 30,
    backupNotice: "Backup retention disclosure.",
  };
  expect(SafetyReportResultSchema.parse({ phase: "policy", policy })).toMatchObject({ policy });
  for (const extra of [
    { recipient: "" },
    { recipient: "   " },
    { recipient: "Two\nlines" },
    { recipient: "x".repeat(121) },
    { retentionDays: 0 },
    { retentionDays: Infinity },
    { backupNotice: "" },
    { version: "v1?" },
  ])
    expect(
      SafetyReportResultSchema.safeParse({ phase: "policy", policy: { ...policy, ...extra } })
        .success,
    ).toBe(false);
  const receipt = {
    phase: "received",
    receiptId: submission.requestId,
    receivedAt: "2026-09-12T20:00:00+00:00",
  };
  expect(SafetyReportResultSchema.parse(receipt)).toEqual(receipt);
  for (const extra of [
    { receivedAt: "sometime" },
    { token: "secret" },
    { reporterId: "identity" },
    { phase: "resolved" },
  ])
    expect(SafetyReportResultSchema.safeParse({ ...receipt, ...extra }).success).toBe(false);
});
