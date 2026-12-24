import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  completeSourceInference,
  type SourceWorkerDependencies,
} from "../../models/remote-models/index.js";
import { judgeGoal, type GoalJudgeInput } from "./judge.js";
import { createManagedGoal, restoreManagedGoal } from "./state.js";
import { applyManagedGoalCommand, parseManagedGoalCommand } from "./commands.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
vi.mock("../../models/remote-models/index.js", () => ({ completeSourceInference: vi.fn() }));
const complete = vi.mocked(completeSourceInference);
let root: string;
beforeEach(async () => {
  root = await createTempDir("amble-goal-judge-", { cleanup: "manual" });
  await writeFile(join(root, "result.txt"), "actual saved result");
  complete.mockReset();
  complete.mockResolvedValue({
    text: JSON.stringify({ agree: true, reasons: "The saved result matches the objective." }),
    toolCalls: [],
  });
});
afterEach(async () => {
  await removeTempDir(root);
});
function input(): GoalJudgeInput {
  return {
    objective: "Save the result",
    evidence: "Saved",
    files: ["result.txt"],
    cwd: root,
    provider: "claude",
    model: "judge-model",
    signal: new AbortController().signal,
    source: { assertAuthorized: () => {} } as SourceWorkerDependencies,
    assertCurrent: async () => {},
    assertCurrentSync: () => {},
  };
}
test("reads actual workspace bytes through the gateway for independent tool-free judging", async () => {
  await expect(judgeGoal(input())).resolves.toMatchObject({ agree: true });
  const request = complete.mock.calls[0]![0];
  expect(request.input.tools).toEqual([]);
  expect(JSON.parse(request.input.messages[1]!.content as string).workspaceFiles[0]).toMatchObject({
    path: "result.txt",
    text: "actual saved result",
    digest: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});
test.each(["../../outside.txt", ".env", "password.txt"])(
  "denies unapproved evidence path %s before inference",
  async (path) => {
    await expect(judgeGoal({ ...input(), files: [path] })).rejects.toThrow();
    expect(complete).not.toHaveBeenCalled();
  },
);
test("requires saved content, never worker claims alone", async () => {
  await expect(judgeGoal({ ...input(), files: [] })).resolves.toMatchObject({ agree: false });
  expect(complete).not.toHaveBeenCalled();
});
test("does not accept a changed workspace", async () => {
  complete.mockImplementationOnce(async () => {
    await writeFile(join(root, "result.txt"), "changed result");
    return { text: JSON.stringify({ agree: true, reasons: "Matches" }), toolCalls: [] };
  });
  await expect(judgeGoal(input())).rejects.toThrow("AGENT_GOAL_JUDGE_CHANGED");
});
test("does not accept revoked authority, tool calls or malformed verdicts", async () => {
  let allowed = true;
  complete.mockImplementationOnce(async () => {
    allowed = false;
    return { text: JSON.stringify({ agree: true, reasons: "Matches" }), toolCalls: [] };
  });
  await expect(
    judgeGoal({
      ...input(),
      assertCurrentSync: () => {
        if (!allowed) throw new Error("DENIED");
      },
    }),
  ).rejects.toThrow("DENIED");
  complete.mockResolvedValueOnce({ text: "complete", toolCalls: [] });
  await expect(judgeGoal(input())).rejects.toThrow("AGENT_GOAL_JUDGE_INVALID_RESPONSE");
});
test("owner command configures, disables and restores optional per-goal settings", () => {
  const goal = createManagedGoal("Save result", "agent");
  expect(goal.independentJudge).toBeUndefined();
  const command = parseManagedGoalCommand("/goal judge reviewer selected-model")!;
  const judged = applyManagedGoalCommand(goal, command, "agent")!;
  expect(judged.independentJudge).toEqual({
    agentId: "reviewer",
    model: "selected-model",
    maxAttempts: 2,
  });
  expect(restoreManagedGoal(judged)).toMatchObject({
    independentJudge: judged.independentJudge,
    goal: { status: "paused" },
  });
  expect(
    applyManagedGoalCommand(judged, parseManagedGoalCommand("/goal judge off")!, "agent")!
      .independentJudge,
  ).toBeUndefined();
  expect(() =>
    applyManagedGoalCommand(
      goal,
      parseManagedGoalCommand("/goal judge reviewer model 99")!,
      "agent",
    ),
  ).toThrow("AGENT_GOAL_JUDGE_INVALID");
});
