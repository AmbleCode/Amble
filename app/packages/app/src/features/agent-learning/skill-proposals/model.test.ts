import { describe, expect, it, vi } from "vitest";
import type {
  SkillProposalReviewWire,
  SkillProposalsOperation,
  SkillProposalsResult,
  SkillProposalSummaryWire,
} from "@getpaseo/protocol/skill-proposals";
import { openSkillProposalsModel } from "./model";

const summary: SkillProposalSummaryWire = {
  proposalId: "p1",
  action: "create",
  skillName: "deploy",
  scope: "project",
  projectId: "proj",
  status: "pending",
  origin: "agent",
  rationale: "Repeated steps",
  createdAt: 1,
  scanStatus: "scanned",
  scanSeverity: "none",
};
function review(
  over: { requiresAcknowledgement?: boolean; stale?: boolean } = {},
): SkillProposalReviewWire {
  return {
    proposal: summary,
    digest: "a".repeat(64),
    stale: over.stale ?? false,
    currentRevision: null,
    diff: { lines: [{ type: "add", text: "# deploy" }], added: 1, removed: 0, replacedWhole: true },
    references: [],
    scan: {
      status: "scanned",
      severity: over.requiresAcknowledgement ? "review" : "none",
      requiresAcknowledgement: over.requiresAcknowledgement ?? false,
      findings: over.requiresAcknowledgement ? [{ kind: "hidden", message: "Hidden text" }] : [],
    },
  };
}
function host(reviewed: SkillProposalReviewWire) {
  const calls: SkillProposalsOperation[] = [];
  const port = vi.fn(async (operation: SkillProposalsOperation): Promise<SkillProposalsResult> => {
    calls.push(operation);
    if (operation.action === "list") return { action: "list", proposals: [summary] };
    if (operation.action === "review") return { action: "review", review: reviewed };
    if (operation.action === "approve")
      return { action: "approve", status: "approved", revision: "r1" };
    return { action: "reject", status: "rejected" };
  });
  return { port, calls };
}

describe("skill proposals model", () => {
  it("loads the queue, and shows a failure as a state rather than an empty list", async () => {
    const failing = openSkillProposalsModel(async () => {
      throw new Error("offline");
    });
    await failing.refresh();
    expect(failing.getState().load.status).toBe("failed");
    const { port } = host(review());
    const model = openSkillProposalsModel(port);
    await model.refresh();
    expect(model.getState().load).toEqual({ status: "loaded", proposals: [summary] });
  });

  it("approves the exact digest that was shown, with no acknowledgement for a clean scan", async () => {
    const { port, calls } = host(review());
    const model = openSkillProposalsModel(port);
    await model.openReview("p1");
    expect(model.getState().canApprove).toBe(true);
    await model.approve();
    expect(calls).toContainEqual({
      action: "approve",
      proposalId: "p1",
      reviewedDigest: "a".repeat(64),
    });
    expect(model.getState().open).toEqual({ status: "none" });
  });

  it("will not approve a flagged proposal until the owner acknowledges the findings", async () => {
    const { port, calls } = host(review({ requiresAcknowledgement: true }));
    const model = openSkillProposalsModel(port);
    await model.openReview("p1");
    expect(model.getState().canApprove).toBe(false);
    await model.approve();
    expect(calls.some((call) => call.action === "approve")).toBe(false);
    model.setAcknowledged(true);
    await model.approve();
    expect(calls).toContainEqual({
      action: "approve",
      proposalId: "p1",
      reviewedDigest: "a".repeat(64),
      acknowledgeScan: true,
    });
  });

  it("never approves a stale proposal, and can still reject it", async () => {
    const { port, calls } = host(review({ stale: true }));
    const model = openSkillProposalsModel(port);
    await model.openReview("p1");
    expect(model.getState().canApprove).toBe(false);
    await model.reject();
    expect(calls).toContainEqual({ action: "reject", proposalId: "p1" });
  });

  it("shows the host fixed code when an approval is refused", async () => {
    const port = vi.fn(
      async (operation: SkillProposalsOperation): Promise<SkillProposalsResult> => {
        if (operation.action === "review") return { action: "review", review: review() };
        throw new Error("SKILL_AUTHORING_STALE");
      },
    );
    const model = openSkillProposalsModel(port);
    await model.openReview("p1");
    await model.approve();
    expect(model.getState().error).toContain("SKILL_AUTHORING_STALE");
    expect(model.getState().open.status).toBe("review");
  });
});
