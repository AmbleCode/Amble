import { describe, expect, it } from "vitest";
import { replayConfirmation } from "./replay-confirmation";

describe("replay action review", () => {
  it("retains the existing rebase abort acknowledgement", () => {
    expect(replayConfirmation("abort", "rebase").acknowledgement).toBe(
      "I understand commit identities or edits may be changed or abandoned.",
    );
    expect(replayConfirmation("abort", "merge").acknowledgement).toBeNull();
  });

  it("does not apply the separate Start guard to skip, keep-empty or discard", () => {
    for (const action of ["skip", "keep-empty", "discard"] as const) {
      const review = replayConfirmation(action, "rebase");
      expect(review.acknowledgement).toBeNull();
      expect(review.title).toBe(`Replay ${action}`);
      expect(review.message).toContain("The recovery branch is kept");
    }
  });
});
