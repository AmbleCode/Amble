import { describe, expect, it } from "vitest";
import { cleanPlaybookInput, matchPlaybooks, playbookContext } from "./playbooks.js";

const playbook = (id: string, triggers: string[], instructions = "Do the steps.") => ({
  id,
  dotId: "dot",
  name: id,
  triggers,
  instructions,
});

describe("Bot playbooks", () => {
  it("matches trigger words case-insensitively, at most three under 24k characters", () => {
    const guides = [
      playbook("invoice", ["Invoice"]),
      playbook("refund", ["refund"], "x".repeat(8000)),
      playbook("tax", ["tax"], "x".repeat(8000)),
      playbook("ship", ["ship"], "x".repeat(8000)),
      playbook("other", ["unrelated"]),
    ];
    expect(matchPlaybooks(guides, "Please handle this INVOICE today").map((row) => row.id)).toEqual(
      ["invoice"],
    );
    expect(matchPlaybooks(guides, "invoice refund tax ship").map((row) => row.id)).toEqual([
      "invoice",
      "refund",
      "tax",
    ]);
    expect(matchPlaybooks(guides, "hello")).toEqual([]);
  });

  it("does not match a fourth guide or exceed the total character limit", () => {
    const guides = [
      playbook("a", ["go"], "x".repeat(8000)),
      playbook("b", ["go"], "x".repeat(8000)),
      playbook("c", ["go"], "x".repeat(8000)),
      playbook("d", ["go"], "x"),
    ];
    expect(matchPlaybooks(guides, "go").map((row) => row.id)).toEqual(["a", "b", "c"]);
    const huge = [
      playbook("a", ["go"], "x".repeat(8000)),
      playbook("b", ["go"], "x".repeat(8000)),
      playbook("c", ["go"], "x".repeat(8000)),
    ];
    expect(matchPlaybooks(huge, "go")).toHaveLength(3);
  });

  it("normalizes triggers, rejects duplicates and empty input", () => {
    expect(
      cleanPlaybookInput({
        name: "  Refund   request ",
        triggers: [" refund ", "Refund", "chargeback"],
        instructions: " Check the order. ",
      }),
    ).toEqual({
      name: "Refund request",
      triggers: ["refund", "chargeback"],
      instructions: "Check the order.",
    });
    expect(() => cleanPlaybookInput({ name: "x", triggers: ["a"], instructions: "steps" })).toThrow(
      "BOT_KNOWLEDGE_INVALID",
    );
    expect(() => cleanPlaybookInput({ name: "x", triggers: [""], instructions: "steps" })).toThrow(
      "BOT_KNOWLEDGE_INVALID",
    );
  });

  it("labels guides as reference without granting tools or permissions", () => {
    const text = playbookContext([playbook("refund", ["refund"])]);
    expect(text).toContain("grant no tools or permissions");
    expect(text).toContain("refund");
  });
});
