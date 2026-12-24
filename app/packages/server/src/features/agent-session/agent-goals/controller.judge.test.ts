import { expect, test, vi } from "vitest";
import { ManagedGoalController, type GoalJudgeRequest } from "./controller.js";
import { createManagedGoal, type ManagedGoal } from "./state.js";

async function fixture(maxAttempts = 2, enabled = true) {
  let state: ManagedGoal | undefined = createManagedGoal("Save the result", "agent");
  if (enabled) state.independentJudge = { agentId: "reviewer", model: "review-model", maxAttempts };
  const identity = {};
  let authorized = true;
  const judge = vi.fn(async (_request: GoalJudgeRequest) => ({
    agree: true,
    reasons: "Saved evidence matches the objective.",
  }));
  const append = vi.fn();
  const attention = vi.fn();
  const controller = new ManagedGoalController({
    read: () => ({
      identity,
      provider: "claude",
      state,
      available: true,
      native: false,
      running: false,
      pendingInput: false,
    }),
    write: async (_id, value) => {
      state = value;
    },
    serialize: async (_id, action) => action(),
    enqueue: async () => new Promise<void>(() => {}),
    start: async () => "delivered",
    authorize: async () => ({
      assertCanRun: () => {
        if (!authorized) throw new Error("DENIED");
      },
    }),
    append,
    attention,
    judge,
    validateJudge: async () => {},
    remember: () => {},
    bindHistory: () => {},
    deferContinuation: () => false,
  });
  const command = async (text: string) =>
    controller.command("worker", text)!.run({ emit: () => {} });
  await command("/goal resume");
  let sequence = 0;
  const report = async (status = "complete", evidence = "Saved result") => {
    const token = `run-${sequence++}`;
    const prompt = controller.prepare("worker", token, "continue") as string;
    const nonce = /AMBLE_GOAL_REPORT ([^ ]+)/u.exec(prompt)![1];
    await controller.accepted("worker", token, token);
    controller.assistantText(
      "worker",
      token,
      `AMBLE_GOAL_REPORT ${nonce} ${JSON.stringify({ status, evidence, files: ["result.txt"] })}`,
    );
    await controller.settled("worker", token, "turn_completed", token);
  };
  return {
    controller,
    command,
    report,
    judge,
    append,
    attention,
    state: () => state,
    revoke: () => {
      authorized = false;
    },
  };
}
test("default-off goals retain existing completion receipts without invoking a judge", async () => {
  const f = await fixture(2, false);
  await f.report();
  expect(f.state()?.goal.status).toBe("complete");
  expect(f.judge).not.toHaveBeenCalled();
  f.controller.dispose();
});
test("only judge agreement admits completion", async () => {
  const f = await fixture();
  await f.report();
  expect(f.judge).toHaveBeenCalledTimes(1);
  expect(f.state()).toMatchObject({ judgeAttempts: 1, goal: { status: "complete" } });
  f.controller.dispose();
});
test("disagreement returns reasons to continuations and pauses at the attempt cap", async () => {
  const f = await fixture();
  f.judge.mockResolvedValue({
    agree: false,
    reasons: "The saved output is missing required content.",
  });
  await f.report();
  expect(f.state()).toMatchObject({
    judgeAttempts: 1,
    judgeFeedback: "The saved output is missing required content.",
    goal: { status: "active" },
  });
  expect(f.controller.prepare("worker", "next", "continue")).toContain(
    "The saved output is missing required content.",
  );
  await f.report();
  expect(f.state()).toMatchObject({
    judgeAttempts: 2,
    error: "AGENT_GOAL_JUDGE_LIMIT",
    goal: { status: "paused" },
  });
  await f.command("/goal resume");
  await f.report();
  expect(f.judge).toHaveBeenCalledTimes(2);
  expect(f.state()?.goal.status).toBe("paused");
  f.controller.dispose();
});
test.each(["pause", "clear"])(
  "%s stays prompt during judging and rejects a late agreement",
  async (control) => {
    const f = await fixture();
    let finish!: (value: { agree: boolean; reasons: string }) => void;
    f.judge.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.report();
    await vi.waitFor(() => expect(f.judge).toHaveBeenCalledTimes(1));
    await f.command(`/goal ${control}`);
    finish({ agree: true, reasons: "Late agreement" });
    await pending;
    expect(f.state()?.goal.status).toBe(control === "pause" ? "paused" : undefined);
    expect(f.append.mock.calls.flat().join(" ")).not.toContain("Goal complete.");
    f.controller.dispose();
  },
);
test("revoked authority and unavailable verification pause instead of completing", async () => {
  const f = await fixture();
  f.judge.mockImplementationOnce(async () => {
    f.revoke();
    return { agree: true, reasons: "Matches" };
  });
  await f.report();
  expect(f.state()).toMatchObject({
    error: "AGENT_GOAL_JUDGE_UNAVAILABLE",
    goal: { status: "paused" },
  });
  f.controller.dispose();
});
test("blocked worker receipts preserve the existing blocked owner without judging", async () => {
  const f = await fixture();
  await f.report("blocked", "Owner must supply a dependency");
  expect(f.state()?.goal.status).toBe("blocked");
  expect(f.judge).not.toHaveBeenCalled();
  f.controller.dispose();
});

test("the final host verification fence retains its live review reservation", async () => {
  const f = await fixture();
  f.judge.mockImplementationOnce(async (request) => ({
    agree: true,
    reasons: "Verified",
    assertCurrent: request.assertCurrent,
  }));
  await f.report();
  expect(f.state()?.goal.status).toBe("complete");
  f.controller.dispose();
});
