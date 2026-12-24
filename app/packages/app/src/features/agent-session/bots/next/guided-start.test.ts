import { describe, expect, it } from "vitest";
import { GUIDED_START_INSTRUCTIONS, withGuidedStart } from "./guided-start";

describe("withGuidedStart", () => {
  it("leaves the person's own instructions alone when it is off", () => {
    expect(withGuidedStart("  Find news.  ", false)).toBe("Find news.");
    expect(withGuidedStart("", false)).toBe("");
  });

  it("adds the guided paragraph after their instructions when it is on", () => {
    expect(withGuidedStart("Find news.", true)).toBe(`Find news.\n\n${GUIDED_START_INSTRUCTIONS}`);
    expect(withGuidedStart("", true)).toBe(GUIDED_START_INSTRUCTIONS);
  });
});
