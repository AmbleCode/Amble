import { describe, expect, test, vi } from "vitest";
import { ToollessModelError } from "./model-call.js";
import { createSkillCompare, pickTestTasks } from "./service.js";

const owner = { ownerAllowed: () => true };

function make() {
  const call = vi.fn(async (_input: { system: string; user: string }) => ({
    text: "A reply",
    outputTokens: 3,
  }));
  const service = createSkillCompare({
    chatModel: async () => ({ provider: "test-provider", model: "test" }),
    pastRequests: async () => [{ text: "Summarise this week's notes", at: 2 }],
    assertRunning: async () => {},
    readProposal: async () => null,
    call,
  });
  return { service, call };
}

describe("skill compare", () => {
  test("listing and sizing never call a model", async () => {
    const t = make();
    await t.service.execute(owner, { action: "tasks", agentId: "a" });
    const estimate = await t.service.execute(owner, {
      action: "estimate",
      agentId: "a",
      before: null,
      after: "new skill",
      tasks: ["one task", "two task"],
    });
    expect(estimate).toMatchObject({ type: "estimate", calls: 4, model: "test" });
    expect(t.call).not.toHaveBeenCalled();
  });

  test("an answer is one dry-run call carrying the chosen skill", async () => {
    const t = make();
    await t.service.execute(owner, {
      action: "answer",
      agentId: "a",
      skill: "Always answer in French.",
      task: "Say hello",
    });
    expect(t.call).toHaveBeenCalledTimes(1);
    expect(t.call.mock.calls[0]![0].system).toContain("You have no tools.");
    expect(t.call.mock.calls[0]![0].system).toContain("Always answer in French.");
    expect(t.call.mock.calls[0]![0].user).toBe("Say hello");
  });

  test("only the owner, and a model without a tool-free mode says so", async () => {
    const t = make();
    await expect(
      t.service.execute({ ownerAllowed: () => false }, { action: "tasks", agentId: "a" }),
    ).rejects.toThrow("BOT_SKILL_COMPARE_DENIED");
    t.call.mockRejectedValueOnce(new ToollessModelError("model"));
    await expect(
      t.service.execute(owner, { action: "answer", agentId: "a", skill: null, task: "x" }),
    ).rejects.toThrow("BOT_SKILL_COMPARE_MODEL");
  });

  test("offers recent real requests only", () => {
    const rows = [
      { text: "Summarise this week's notes", at: 1 },
      { text: "Summarise this week's notes", at: 3 },
      { text: "/goal something long enough", at: 4 },
      { text: "ok", at: 5 },
      { text: "Draft a reply to the supplier", at: 6 },
    ];
    expect(pickTestTasks(rows).map((row) => row.text)).toEqual([
      "Draft a reply to the supplier",
      "Summarise this week's notes",
    ]);
  });
});
