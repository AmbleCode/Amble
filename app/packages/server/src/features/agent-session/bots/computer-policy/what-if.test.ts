import { describe, expect, test } from "vitest";
import type { ComputerPolicy } from "./evaluator.js";
import { explainComputerAction } from "./what-if.js";

const open: ComputerPolicy = { revision: 1, rules: [], defaultEffect: "allow" };

describe("what if a Bot did this", () => {
  test("an ordinary page runs, every control passing", () => {
    const answer = explainComputerAction({
      policy: open,
      step: "navigate",
      url: "https://example.com/",
    });
    expect(answer.verdict).toBe("runs");
    expect(answer.steps.map((step) => step.result)).toEqual([
      "passes",
      "passes",
      "passes",
      "passes",
      "passes",
    ]);
  });

  test("the fixed floor stops first and nothing after it is reached", () => {
    const answer = explainComputerAction({
      policy: { ...open, preview: true },
      step: "navigate",
      url: "http://169.254.169.254/latest/meta-data/",
    });
    expect(answer.verdict).toBe("never");
    expect(answer.steps.map((step) => step.result)).toEqual([
      "stops",
      "not_reached",
      "not_reached",
      "not_reached",
      "not_reached",
    ]);
  });

  test("this computer's own listening port is never opened, whatever the rules allow", () => {
    const input = { policy: open, step: "navigate" as const, url: "http://127.0.0.1:7123/" };
    expect(explainComputerAction(input).verdict).toBe("runs");
    expect(explainComputerAction({ ...input, protectedPorts: [7123] }).verdict).toBe("never");
  });

  test("a deny rule blocks and names itself", () => {
    const answer = explainComputerAction({
      policy: {
        ...open,
        rules: [{ effect: "deny", kinds: ["interact"], pattern: "example.com" }],
      },
      step: "click",
      url: "https://example.com/",
      label: "Send",
    });
    expect(answer.verdict).toBe("blocked");
    expect(answer.steps[2]).toEqual({ control: "rules", result: "stops", ruleIndex: 0 });
  });

  test("a send asks even with Ask first off, and Ask first asks for anything", () => {
    const send = explainComputerAction({
      policy: open,
      step: "click",
      url: "https://example.com/",
      label: "Send",
    });
    expect(send).toMatchObject({ verdict: "asks", kind: "send" });
    expect(send.steps[3]).toEqual({ control: "always_ask", result: "asks" });
    const preview = explainComputerAction({
      policy: { ...open, preview: true },
      step: "navigate",
      url: "https://example.com/",
    });
    expect(preview.verdict).toBe("asks");
    expect(preview.steps[4]).toEqual({ control: "ask_first", result: "asks" });
  });

  test("typing a password is left to the Owner", () => {
    const answer = explainComputerAction({
      policy: open,
      step: "type",
      url: "https://example.com/login",
      label: "Password",
    });
    expect(answer).toMatchObject({ verdict: "owner_does_it", kind: "credential_change" });
  });
});
