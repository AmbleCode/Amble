import { describe, expect, test } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";
import {
  SkillProposalsOperationSchema,
  SkillProposalsResultSchema,
  SkillProposalSummarySchema,
} from "./skill-proposals.js";

const summary = {
  proposalId: "p1",
  action: "patch",
  skillName: "helper",
  scope: "project",
  projectId: "proj",
  status: "pending",
  origin: "agent",
  rationale: "Because",
  createdAt: 1,
  scanStatus: "scanned",
  scanSeverity: "none",
} as const;
const digest = "a".repeat(64);
const request = (operation: unknown) => ({
  type: "agent.skills.proposals.request",
  requestId: "r",
  operation,
});

// COMPAT(botSuggestions): two additive operations; `list` and every earlier shape are untouched.
describe("skill proposal suggestions", () => {
  test("list_suggestions and revise parse, are strict, and ride the session union", () => {
    for (const operation of [
      { action: "list_suggestions" },
      { action: "list_suggestions", agentId: "a", projectId: "p", status: "pending" },
      { action: "revise", proposalId: "p1", expectedDigest: digest, content: "# Skill" },
    ])
      expect(SessionInboundMessageSchema.safeParse(request(operation)).success).toBe(true);
    for (const bad of [
      { action: "list_suggestions", extra: 1 },
      { action: "list_suggestions", status: "other" },
      { action: "revise", proposalId: "p1", expectedDigest: "x", content: "c" },
      { action: "revise", proposalId: "p1", expectedDigest: digest, content: "" },
      { action: "revise", proposalId: "p1", expectedDigest: digest, content: "c".repeat(24001) },
    ])
      expect(SkillProposalsOperationSchema.safeParse(bad).success).toBe(false);
  });

  test("suggestions carry proposedBy; the older list response is unchanged and still refuses it", () => {
    const row = { ...summary, proposedBy: { agentId: "a1", projectId: "proj" } };
    expect(
      SkillProposalsResultSchema.safeParse({ action: "suggestions", proposals: [row] }).success,
    ).toBe(true);
    expect(
      SkillProposalsResultSchema.safeParse({ action: "list", proposals: [summary] }).success,
    ).toBe(true);
    expect(SkillProposalsResultSchema.safeParse({ action: "list", proposals: [row] }).success).toBe(
      false,
    );
    expect(SkillProposalSummarySchema.safeParse(summary).success).toBe(true);
    expect(
      SkillProposalsResultSchema.safeParse({ action: "suggestions", proposals: [summary] }).success,
    ).toBe(false);
  });

  test("revised answers with the new digest and the rescan summary", () => {
    const result = {
      action: "revised",
      proposalId: "p1",
      digest,
      scan: { status: "scanned", severity: "none", requiresAcknowledgement: false, findings: [] },
    };
    expect(SkillProposalsResultSchema.safeParse(result).success).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "agent.skills.proposals.response",
        payload: { requestId: "r", result },
      }).success,
    ).toBe(true);
  });
});

test("server_info carries the optional botSuggestions flag and still parses without it", () => {
  const base = { status: "server_info", serverId: "srv_test" } as const;
  expect(
    ServerInfoStatusPayloadSchema.parse({ ...base, features: { botSuggestions: true } }).features,
  ).toEqual({ botSuggestions: true });
  expect(
    ServerInfoStatusPayloadSchema.parse({ ...base, features: { botKnowledge: true } }).features,
  ).toEqual({ botKnowledge: true });
});
