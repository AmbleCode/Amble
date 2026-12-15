import { describe, expect, it, vi } from "vitest";
import type {
  BotKnowledgeRequest,
  BotKnowledgeResult,
  BotLearningProposal,
} from "@getpaseo/protocol/bot-knowledge";
import {
  authoringSuggestions,
  createSuggestionsModel,
  knowledgeSuggestions,
  mergeSuggestions,
  reviewedContent,
  type AuthoringReview,
  type AuthoringSuggestionRow,
  type SuggestionsPorts,
} from "./model";

const target = { agentId: "agent-1", dotId: "dot-1" };
const digest = (n: string) => n.repeat(64).slice(0, 64);

function proposal(patch: Partial<BotLearningProposal> = {}): BotLearningProposal {
  return {
    id: "p1",
    requestId: "r1",
    digest: digest("a"),
    kind: "memory",
    title: "Prefers short answers",
    content: "Keep answers short.",
    captureIds: ["c1"],
    origin: {
      agentId: "agent-1",
      dotId: "dot-1",
      bindingRevision: 1,
      pageBindingRevision: 1,
      enrollmentId: "e1",
      createdAt: 1000,
      method: "agent-reported",
    },
    decision: "pending",
    decidedAt: null,
    memoryId: null,
    appliedSkill: null,
    ...patch,
  };
}

function snapshotResult(proposals: BotLearningProposal[]): BotKnowledgeResult {
  return {
    type: "snapshot",
    snapshot: {
      generation: 1,
      binding: null,
      latestCapture: null,
      archive: [],
      memories: [],
      proposals,
    },
  };
}

const row = (patch: Partial<AuthoringSuggestionRow> = {}): AuthoringSuggestionRow => ({
  proposalId: "s1",
  action: "patch",
  skillName: "deploy",
  scope: "project",
  projectId: "proj",
  status: "pending",
  rationale: "Steps changed",
  createdAt: 2000,
  proposedBy: { agentId: "agent-1" },
  ...patch,
});

const review = (patch: Partial<AuthoringReview> = {}): AuthoringReview => ({
  digest: digest("b"),
  stale: false,
  scan: { status: "scanned", requiresAcknowledgement: false, findings: [] },
  diff: {
    lines: [
      { type: "ctx", text: "# deploy" },
      { type: "del", text: "old" },
      { type: "add", text: "new" },
    ],
  },
  ...patch,
});

function setup(proposals: BotLearningProposal[], extra: Partial<SuggestionsPorts> = {}) {
  const requests: BotKnowledgeRequest[] = [];
  let current = proposals;
  const ports: SuggestionsPorts = {
    suggestionsSupported: false,
    knowledge: vi.fn(async (request: BotKnowledgeRequest) => {
      requests.push(request);
      if (request.action === "decide_proposal") {
        current = current.map((item) =>
          item.id === request.proposalId
            ? { ...item, decision: request.decision === "approve" ? "approved" : "declined" }
            : item,
        );
        return { type: "proposal", proposal: current[0]! } as BotKnowledgeResult;
      }
      return snapshotResult(current);
    }),
    ...extra,
  };
  return { ports, requests, model: createSuggestionsModel(target, ports) };
}

describe("suggestion read model", () => {
  it("keeps pending items and approved skill drafts with no place yet, for this Bot only", () => {
    const items = knowledgeSuggestions(
      [
        proposal({ id: "a" }),
        proposal({ id: "b", decision: "declined" }),
        proposal({ id: "c", kind: "skill", decision: "approved" }),
        proposal({
          id: "d",
          kind: "skill",
          decision: "approved",
          appliedSkill: { id: "s", projectId: null, revision: digest("c") },
        }),
        proposal({ id: "e", origin: { ...proposal().origin, dotId: "other" } }),
      ],
      target,
    );
    expect(items.map((item) => [item.id, item.stage])).toEqual([
      ["a", "pending"],
      ["c", "placing"],
    ]);
  });

  it("keeps only this agent's pending skill-authoring suggestions and merges newest first", () => {
    const authoring = authoringSuggestions(
      [
        row(),
        row({ proposalId: "s2", status: "approved" }),
        row({ proposalId: "s3", proposedBy: { agentId: "other" } }),
        row({ proposalId: "s4", proposedBy: null }),
      ],
      target,
    );
    expect(authoring.map((item) => item.id)).toEqual(["s1"]);
    const merged = mergeSuggestions(knowledgeSuggestions([proposal()], target), authoring);
    expect(merged.map((item) => item.store)).toEqual(["authoring", "knowledge"]);
  });

  it("opens the editor on the host's whole file, else the kept diff lines", () => {
    expect(reviewedContent(review())).toBe("# deploy\nnew");
    expect(reviewedContent(review({ afterContent: "whole" }))).toBe("whole");
  });
});

describe("suggestion actions", () => {
  it("writes nothing on refresh and shows what is waiting", async () => {
    const { model, requests } = setup([proposal()]);
    await model.refresh();
    expect(model.getState().items).toHaveLength(1);
    expect(requests.map((request) => request.action)).toEqual(["snapshot"]);
  });

  it("Save approves the exact reviewed digest, then re-reads", async () => {
    const { model, requests } = setup([proposal()]);
    await model.refresh();
    expect(await model.save("knowledge:p1")).toBe(true);
    expect(requests.at(1)).toMatchObject({
      action: "decide_proposal",
      proposalId: "p1",
      expectedDigest: digest("a"),
      decision: "approve",
    });
    expect(model.getState().items).toHaveLength(0);
  });

  it("an approved skill draft stays as a place-to-save step until it is applied", async () => {
    const { model } = setup([proposal({ kind: "skill", title: "Deploy skill" })]);
    await model.refresh();
    await model.save("knowledge:p1");
    expect(model.getState().items.map((item) => item.stage)).toEqual(["placing"]);
  });

  it("Dismiss declines and the suggestion leaves the card", async () => {
    const { model, requests } = setup([proposal()]);
    await model.refresh();
    await model.dismiss("knowledge:p1");
    expect(requests.at(1)).toMatchObject({ action: "decide_proposal", decision: "decline" });
    expect(model.getState().items).toHaveLength(0);
  });

  it("a failed Save keeps the item and reports a plain code", async () => {
    const { ports, model } = setup([proposal()]);
    await model.refresh();
    vi.mocked(ports.knowledge).mockRejectedValueOnce(new Error("BOT_KNOWLEDGE_REVIEW_CHANGED"));
    expect(await model.save("knowledge:p1")).toBe(false);
    expect(model.getState().error).toBe("BOT_KNOWLEDGE_REVIEW_CHANGED");
    expect(model.getState().items).toHaveLength(1);
  });

  it("Edit changes only the waiting suggestion and Save then uses the revised digest", async () => {
    const revised = proposal({ title: "New", content: "New text", digest: digest("d") });
    const reviseKnowledge = vi.fn(async () => revised);
    const { model, requests } = setup([proposal()], {
      suggestionsSupported: true,
      reviseKnowledge,
    });
    await model.refresh();
    await model.revise("knowledge:p1", { title: "New", content: "New text" });
    expect(reviseKnowledge).toHaveBeenCalledOnce();
    expect(requests.map((request) => request.action)).toEqual(["snapshot"]);
    expect(model.getState().items[0]).toMatchObject({ title: "New", digest: digest("d") });
    await model.save("knowledge:p1");
    expect(requests.at(1)).toMatchObject({
      action: "decide_proposal",
      expectedDigest: digest("d"),
    });
  });

  it("Edit is a no-op on a host without suggestions support", async () => {
    const reviseKnowledge = vi.fn();
    const { model } = setup([proposal()], { reviseKnowledge });
    await model.refresh();
    await model.revise("knowledge:p1", { title: "x", content: "y" });
    expect(reviseKnowledge).not.toHaveBeenCalled();
  });

  it("a skill-authoring suggestion that needs acknowledgement waits for it before approving", async () => {
    const approve = vi.fn(async () => undefined);
    const flagged = review({
      scan: {
        status: "scanned",
        requiresAcknowledgement: true,
        findings: [{ message: "runs a shell command" }],
      },
    });
    const authoring = {
      list: vi.fn(async () => [row()]),
      review: vi.fn(async () => flagged),
      approve,
      reject: vi.fn(async () => undefined),
      revise: vi.fn(),
    };
    const { model } = setup([], { suggestionsSupported: true, authoring });
    await model.refresh();
    await model.save("authoring:s1");
    expect(approve).not.toHaveBeenCalled();
    expect(model.getState().review?.data.scan.findings).toHaveLength(1);
    model.acknowledge(true);
    await model.save("authoring:s1");
    expect(approve).toHaveBeenCalledWith({
      proposalId: "s1",
      reviewedDigest: digest("b"),
      acknowledgeScan: true,
    });
  });

  it("a stale skill-authoring suggestion is never approved", async () => {
    const approve = vi.fn(async () => undefined);
    const authoring = {
      list: vi.fn(async () => [row()]),
      review: vi.fn(async () => review({ stale: true })),
      approve,
      reject: vi.fn(async () => undefined),
      revise: vi.fn(),
    };
    const { model } = setup([], { suggestionsSupported: true, authoring });
    await model.refresh();
    await model.save("authoring:s1");
    await model.save("authoring:s1");
    expect(approve).not.toHaveBeenCalled();
    expect(model.getState().review?.data.stale).toBe(true);
  });

  it("an older host never lists skill-authoring suggestions", async () => {
    const list = vi.fn(async () => [row()]);
    const authoring = {
      list,
      review: vi.fn(),
      approve: vi.fn(),
      reject: vi.fn(),
      revise: vi.fn(),
    };
    const { model } = setup([], { suggestionsSupported: false, authoring });
    await model.refresh();
    expect(list).not.toHaveBeenCalled();
    expect(model.getState().items).toEqual([]);
  });

  it("Edit is not offered for a removal suggestion", async () => {
    const authoring = {
      list: vi.fn(async () => [row({ action: "archive" })]),
      review: vi.fn(async () => review()),
      approve: vi.fn(),
      reject: vi.fn(),
      revise: vi.fn(),
    };
    const { model } = setup([], { suggestionsSupported: true, authoring });
    await model.refresh();
    expect(await model.editableContent("authoring:s1")).toBeNull();
  });
});
