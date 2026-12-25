import { describe, expect, it } from "vitest";
import { APPROVAL_FACTS_KEY, approvalFactsOf, ApprovalFactsSchema } from "./approval-facts.js";

describe("approval facts", () => {
  it("reads the facts a request carries and nothing malformed", () => {
    const facts = {
      runsOn: {
        where: "sandbox",
        source: "configured",
        network: { policy: "off", source: "configured" },
      },
      recipients: [{ field: "to", value: "a@b.example", shownAs: "Ann" }],
      sharedChat: { answerBy: "owner", always: false },
    };
    expect(approvalFactsOf({ [APPROVAL_FACTS_KEY]: facts })).toEqual(facts);
    expect(
      approvalFactsOf({ [APPROVAL_FACTS_KEY]: { runsOn: { where: "moon", source: "verified" } } }),
    ).toBeNull();
    expect(approvalFactsOf({ [APPROVAL_FACTS_KEY]: { extra: true } })).toBeNull();
    expect(approvalFactsOf(undefined)).toBeNull();
    expect(ApprovalFactsSchema.safeParse({}).success).toBe(true);
  });
});
