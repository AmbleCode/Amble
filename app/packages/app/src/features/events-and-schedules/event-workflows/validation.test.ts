import { expect, test } from "vitest";
import { invalidWorkflowDraft } from "./validation";
test.each(["", " ", "0", "1.5", "86401", "no"])(
  "partial/invalid running edit %s never submits an old bound",
  (seconds) => {
    expect(
      invalidWorkflowDraft({
        conversationSelected: true,
        provider: "codex",
        prompt: "repair",
        seconds,
        cost: "",
      }),
    ).toBe(true);
  },
);
test("cost stops are unsupported for every provider, including a retired hosted one", () => {
  const draft = {
    conversationSelected: true,
    provider: "codex",
    prompt: "repair",
    seconds: "30",
    cost: "1.25",
  };
  expect(invalidWorkflowDraft(draft)).toBe(true);
  expect(invalidWorkflowDraft({ ...draft, provider: "amble-ai" })).toBe(true);
  expect(invalidWorkflowDraft({ ...draft, cost: "" })).toBe(false);
});
