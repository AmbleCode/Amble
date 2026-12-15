import { describe, expect, it } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import { botsLearningProposal, isBotsLearningProposalTool } from "./model";
import { proposalDiff, proposalDiffPrefix } from "./proposal-diff";

const digest = "a".repeat(64);
const proposal: BotLearningProposal = {
  id: "proposal-1",
  requestId: "request-1",
  digest,
  kind: "skill",
  title: "Launch checklist",
  content: "---\nname: launch-checklist\n---\n\nCheck the store listing.",
  captureIds: ["capture-1"],
  origin: {
    agentId: "agent",
    dotId: "dot",
    bindingRevision: 1,
    pageBindingRevision: 1,
    enrollmentId: "enrollment",
    createdAt: 1,
    method: "agent-reported",
  },
  decision: "pending",
  decidedAt: null,
  memoryId: null,
  appliedSkill: null,
};

const output = (value: unknown): ToolCallDetail => ({ type: "unknown", input: {}, output: value });

describe("a Bot's learning proposal in the timeline", () => {
  it("reads the proposal from the call's own result", () => {
    expect(
      botsLearningProposal(
        "mcp__bots__propose_bot_learning",
        "completed",
        output({ type: "proposal", proposal }),
      ),
    ).toEqual(proposal);
    expect(
      botsLearningProposal(
        "propose_song_learning",
        "completed",
        output(JSON.stringify({ type: "proposal", proposal })),
      ),
    ).toEqual(proposal);
  });

  it("recognizes only the proposing tools", () => {
    expect(isBotsLearningProposalTool("propose_bot_learning")).toBe(true);
    expect(isBotsLearningProposalTool("propose_song_learning")).toBe(true);
    expect(isBotsLearningProposalTool("read_bot_knowledge")).toBe(false);
  });

  it("draws nothing for a failed, running or unrelated result", () => {
    expect(
      botsLearningProposal(
        "propose_bot_learning",
        "failed",
        output({ type: "proposal", proposal }),
      ),
    ).toBeNull();
    expect(
      botsLearningProposal(
        "propose_bot_learning",
        "completed",
        output({ type: "proposal", proposal: { ...proposal, digest: "nope" } }),
      ),
    ).toBeNull();
    expect(
      botsLearningProposal(
        "read_bot_knowledge",
        "completed",
        output({ type: "proposal", proposal }),
      ),
    ).toBeNull();
    expect(
      botsLearningProposal("propose_bot_learning", "completed", { type: "shell", command: "x" }),
    ).toBeNull();
  });
});

describe("what a proposal changes", () => {
  it("shows a new proposal as added lines", () => {
    const diff = proposalDiff(null, "one\ntwo\n");
    expect(diff.lines).toEqual([
      { change: "add", text: "one" },
      { change: "add", text: "two" },
    ]);
    expect(diff.truncated).toBe(false);
  });

  it("keeps unchanged lines and marks the rest", () => {
    const diff = proposalDiff("one\ntwo\nthree", "one\nTWO\nthree");
    expect(diff.lines).toEqual([
      { change: "same", text: "one" },
      { change: "remove", text: "two" },
      { change: "add", text: "TWO" },
      { change: "same", text: "three" },
    ]);
  });

  it("treats identical text as unchanged", () => {
    expect(proposalDiff("same", "same").lines).toEqual([{ change: "same", text: "same" }]);
  });

  it("bounds a long proposal instead of filling the transcript", () => {
    const diff = proposalDiff(null, Array.from({ length: 500 }, (_, i) => `line ${i}`).join("\n"));
    expect(diff.lines).toHaveLength(400);
    expect(diff.truncated).toBe(true);
  });

  it("prefixes each line so color is never the only signal", () => {
    expect(proposalDiffPrefix("add")).toBe("+");
    expect(proposalDiffPrefix("remove")).toBe("-");
    expect(proposalDiffPrefix("same")).toBe(" ");
  });
});
