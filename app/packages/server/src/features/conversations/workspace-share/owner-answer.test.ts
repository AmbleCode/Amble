import { describe, expect, it } from "vitest";
import { ownerDecisionFor } from "./owner-answer.js";

describe("ownerDecisionFor", () => {
  it("counts only a person's answer on the Owner's own connection", () => {
    expect(ownerDecisionFor({ ownerClient: true, answeredBy: "person" })).toBe(true);
  });

  it("refuses an Owner connection that doesn't say a person answered", () => {
    // Previous-release apps, the cross-computer agent bridge and the command line.
    expect(ownerDecisionFor({ ownerClient: true })).toBe(false);
    expect(ownerDecisionFor({ ownerClient: true, answeredBy: undefined })).toBe(false);
  });

  it("refuses anyone else, whatever they say", () => {
    expect(ownerDecisionFor({ ownerClient: false, answeredBy: "person" })).toBe(false);
  });
});
