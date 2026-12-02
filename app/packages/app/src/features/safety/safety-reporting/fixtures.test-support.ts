import type { SafetyReportPolicy } from "@getpaseo/protocol/safety-reporting";
import type { ReportDraft } from "./controller";
export const fixturePolicy: SafetyReportPolicy = {
  version: "fixture-v1",
  recipient: "Amble Safety Reviewer",
  contact: "support@lyrestudio.net",
  retentionDays: 30,
  backupNotice: "Isolated fixture backup policy.",
};
export const fixtureDraft: ReportDraft = {
  scope: "response",
  reason: "harm",
  excerpt: "Benign selected response",
  comment: "",
  contact: "",
  consent: true,
};
export const fixtureReceipt = {
  phase: "received" as const,
  receiptId: "11111111-1111-4111-8111-111111111111",
  receivedAt: "2030-01-01T00:00:00Z",
};
