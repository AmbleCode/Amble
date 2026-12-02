import { describe, expect, it } from "vitest";
import { managerFixture } from "./fixtures.test-support";
import { managerTaskJourney } from "./task-journey-model";

function setup() {
  const task = managerFixture().tasks[0];
  task.approved = {
    proposalRevision: task.proposal.revision,
    proposalDigest: task.proposal.digest,
    requestId: "approval",
    approvedAt: task.createdAt,
  };
  return task;
}
describe("Manager task journey evidence", () => {
  it("shows future work as not started before approval", () => {
    const task = managerFixture().tasks[0];
    expect(managerTaskJourney(task).map(({ tone }) => tone)).toEqual([
      "attention",
      "pending",
      "pending",
    ]);
  });
  it("does not override the host's awaiting-approval state with retained approval metadata", () => {
    expect(managerTaskJourney(setup())[0]).toMatchObject({
      tone: "attention",
      status: "manager.state.awaiting_approval",
    });
  });
  it.each(["revision", "digest"] as const)(
    "does not reuse an approval after proposal %s drift",
    (field) => {
      const task = setup();
      task.state = "working";
      if (field === "revision") task.proposal.revision++;
      else task.proposal.digest = "b".repeat(64);
      expect(managerTaskJourney(task)[0].tone).toBe("unknown");
    },
  );
  it.each(["cancelled", "failed", "needs_input"] as const)(
    "keeps an unapproved %s proposal distinct from interrupted work",
    (state) => {
      const task = managerFixture().tasks[0];
      task.state = state;
      const stages = managerTaskJourney(task);
      expect(stages[0].status).toBe(`manager.state.${state}`);
      expect(stages.slice(1).map(({ status }) => status)).toEqual([
        "manager.journey.notStarted",
        "manager.journey.notStarted",
      ]);
    },
  );
  it("does not infer an approval from delegated origin", () => {
    const task = managerFixture().tasks[0];
    task.state = "working";
    task.delegated = {
      sourceHostId: "source",
      sourceTaskId: "source-task",
      sourceManagerId: "source-manager",
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    };
    expect(managerTaskJourney(task)[0].tone).toBe("unknown");
  });
  it("does not call a queued record unstarted when its approval proof is unavailable", () => {
    const task = managerFixture().tasks[0];
    task.state = "cancelled";
    task.queue = { parentId: "parent", requestId: "request", batchId: "batch" };
    expect(managerTaskJourney(task).map(({ tone }) => tone)).toEqual([
      "unknown",
      "unknown",
      "unknown",
    ]);
  });
  it.each(["queued", "working", "waiting_remote"] as const)(
    "keeps %s distinct from finished work",
    (state) => {
      const task = setup();
      task.state = state;
      const stages = managerTaskJourney(task);
      expect(stages[0].tone).toBe("done");
      expect(stages[1].status).toBe(`manager.state.${state}`);
      expect(stages[1].tone).not.toBe("done");
      expect(stages[2].tone).toBe("pending");
    },
  );
  it.each(["failed", "cancelled", "uncertain", "needs_input"] as const)(
    "does not invent an interrupted stage for %s",
    (state) => {
      const task = setup();
      task.state = state;
      expect(
        managerTaskJourney(task)
          .slice(1)
          .map(({ tone }) => tone),
      ).toEqual(["unknown", "unknown"]);
    },
  );
  it("does not manufacture a passed review from the overall completed state", () => {
    const task = setup();
    task.state = "complete";
    expect(managerTaskJourney(task)[2].tone).toBe("unknown");
  });
  it("marks an older result review outdated even if it passed", () => {
    const task = setup();
    task.state = "ready";
    task.resultRevision = 2;
    task.review = {
      attemptId: "review",
      resultRevision: 1,
      status: "passed",
      outputDigests: [],
      summary: "Older output",
    };
    expect(managerTaskJourney(task)[2]).toMatchObject({
      tone: "attention",
      status: "manager.reviewState.stale",
    });
  });
  it.each(["ready", "complete"] as const)(
    "shows current passed review evidence for %s",
    (state) => {
      const task = setup();
      task.state = state;
      task.resultRevision = 1;
      task.review = {
        attemptId: "current",
        resultRevision: 1,
        status: "passed",
        outputDigests: [],
        summary: "Reviewed",
      };
      expect(managerTaskJourney(task).map(({ tone }) => tone)).toEqual(["done", "done", "done"]);
    },
  );
  it("shows the host's current review phase without inventing its verdict", () => {
    const task = setup();
    task.state = "in_review";
    expect(managerTaskJourney(task)[2]).toMatchObject({
      tone: "current",
      status: "manager.state.in_review",
    });
    task.resultRevision = 2;
    task.review = {
      attemptId: "older",
      resultRevision: 1,
      status: "passed",
      outputDigests: [],
      summary: "Older output",
    };
    expect(managerTaskJourney(task)[2]).toMatchObject({
      tone: "current",
      status: "manager.state.in_review",
    });
  });
  it("retains an explicit stale status for the current result", () => {
    const task = setup();
    task.state = "ready";
    task.review = {
      attemptId: "stale",
      resultRevision: 0,
      status: "stale",
      outputDigests: [],
      summary: "Outdated",
    };
    expect(managerTaskJourney(task)[2]).toMatchObject({
      tone: "attention",
      status: "manager.reviewState.stale",
    });
  });
  it("retains a current negative review while work is being repaired", () => {
    const task = setup();
    task.state = "working";
    task.resultRevision = 1;
    task.review = {
      attemptId: "review",
      resultRevision: 1,
      status: "needs_rework",
      outputDigests: [],
      summary: "Fix the output",
    };
    const stages = managerTaskJourney(task);
    expect(stages[1].tone).toBe("current");
    expect(stages[2]).toMatchObject({
      tone: "attention",
      status: "manager.reviewState.needs_rework",
    });
    task.review.status = "passed";
    expect(managerTaskJourney(task)[2]).toMatchObject({
      tone: "done",
      status: "manager.reviewState.passed",
    });
    expect(task.state).toBe("working");
  });
});
