import { describe, expect, it } from "vitest";
import { actionDetails } from "./action-details";
import { ownerWhyKey, connectionWhyKey } from "./why-asked";

describe("approval card rows", () => {
  it("puts recipients and subject first and keeps the written text", () => {
    expect(
      actionDetails({
        body: "Hi there",
        subject: "Plan",
        to: ["a@example.test", "b@example.test"],
        bcc: "c@example.test",
        message_ts: "1797096216.000100",
      }),
    ).toEqual({
      command: null,
      lines: [
        { label: "To", value: "a@example.test, b@example.test" },
        { label: "Bcc", value: "c@example.test" },
        { label: "Subject", value: "Plan" },
      ],
      message: "Hi there",
    });
  });

  it("keeps a command whole", () => {
    const command = `rm -rf ./build && ${"echo x && ".repeat(200)}true`;
    expect(actionDetails({ command, timeout: 5 }).command).toBe(command);
  });

  it("guesses nothing from nested or unnamed values", () => {
    expect(actionDetails({ options: { to: "x" }, ref: "e1", count: 2 })).toEqual({
      command: null,
      lines: [],
      message: null,
    });
  });
});

describe("why an approval asks", () => {
  it("names the kind, or the settings", () => {
    expect(connectionWhyKey("delete")).toBe("botsApprovalCard.why.delete");
    expect(connectionWhyKey(undefined)).toBe("botsApprovalCard.why.other");
    expect(ownerWhyKey({})).toBe("botsApprovalCard.why.widen");
    expect(ownerWhyKey({ target: { host: null, detail: "Click" }, actionKind: "other" })).toBe(
      "botsApprovalCard.why.rules",
    );
    expect(ownerWhyKey({ target: { host: null, detail: "Click" }, actionKind: "post" })).toBe(
      "botsApprovalCard.why.post",
    );
  });
});
