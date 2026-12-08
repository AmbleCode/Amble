import { describe, expect, it } from "vitest";
import {
  BotOwnerApprovalRowSchema,
  BotOwnerApprovalsRequestSchema,
  BotOwnerApprovalsResultSchema,
} from "./bot-owner-approvals.js";

const row = {
  id: "a1",
  kind: "grant_computer" as const,
  targetBotId: "agent",
  summary: "Preview: Click an element on example.com",
  createdAt: 1,
  expiresAt: 2,
};

describe("owner approvals (ADR-0108, ADR-0160)", () => {
  it("an older row and a plain decide still parse", () => {
    expect(BotOwnerApprovalRowSchema.safeParse(row).success).toBe(true);
    expect(
      BotOwnerApprovalsRequestSchema.safeParse({
        action: "decide",
        approvalId: "a1",
        decision: "decline",
      }).success,
    ).toBe(true);
    expect(
      BotOwnerApprovalsResultSchema.safeParse({ approvals: [row], outcome: "declined" }).success,
    ).toBe(true);
  });

  it("carries the business kind, offered answers and a redacted target as optional fields", () => {
    const capable = {
      ...row,
      actionKind: "send",
      answers: ["once", "conversation", "always"],
      target: { host: "example.com", detail: "Click an element" },
    };
    expect(BotOwnerApprovalRowSchema.safeParse(capable).success).toBe(true);
    // Strict: page text, typed text, arguments or a path have no channel into the row.
    for (const extra of [
      { text: "secret" },
      { url: "https://example.com/x" },
      { arguments: { to: "a@b" } },
      { answers: ["deny"] },
      { actionKind: "transfer" },
    ])
      expect(BotOwnerApprovalRowSchema.safeParse({ ...capable, ...extra }).success).toBe(false);
  });

  it("accepts an answer on an approve request only", () => {
    for (const answer of ["once", "conversation", "always"] as const)
      expect(
        BotOwnerApprovalsRequestSchema.safeParse({
          action: "decide",
          approvalId: "a1",
          decision: "approve",
          answer,
        }).success,
      ).toBe(true);
    expect(
      BotOwnerApprovalsRequestSchema.safeParse({
        action: "decide",
        approvalId: "a1",
        decision: "approve",
        answer: "deny",
      }).success,
    ).toBe(false);
    expect(
      BotOwnerApprovalsRequestSchema.safeParse({ action: "list", answer: "once" }).success,
    ).toBe(false);
  });
});
