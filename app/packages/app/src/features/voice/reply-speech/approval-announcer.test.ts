import { describe, expect, it, vi } from "vitest";
import { approvalSpeechText, createApprovalAnnouncer } from "./approval-announcer";

function setup() {
  const speak = vi.fn();
  const stopIfSpeaking = vi.fn();
  return { speak, stopIfSpeaking, announcer: createApprovalAnnouncer({ speak, stopIfSpeaking }) };
}

describe("approval announcer", () => {
  it("speaks a new approval once, not on repeat", () => {
    const { announcer, speak } = setup();
    const req = { id: "p1", name: "bash", title: "run npm test" };
    announcer.observe("Scout", [req]);
    announcer.observe("Scout", [req]);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledWith("approval:p1", "Scout needs approval to run npm test.");
  });

  it("stops the line when the request is resolved", () => {
    const { announcer, stopIfSpeaking } = setup();
    announcer.observe("Scout", [{ id: "p1", name: "bash" }]);
    announcer.observe("Scout", []);
    expect(stopIfSpeaking).toHaveBeenCalledWith("approval:p1");
  });

  it("stays silent for approvals already pending when primed", () => {
    const { announcer, speak } = setup();
    const req = { id: "p1", name: "bash" };
    announcer.prime([req]);
    announcer.observe("Scout", [req]);
    expect(speak).not.toHaveBeenCalled();
  });

  it("announces a later request id again as new", () => {
    const { announcer, speak } = setup();
    announcer.observe("Scout", [{ id: "p1", name: "a" }]);
    announcer.observe("Scout", [{ id: "p2", name: "b" }]);
    expect(speak).toHaveBeenCalledTimes(2);
  });

  it("falls back without a title and truncates long actions", () => {
    expect(approvalSpeechText("", { id: "x", name: "" })).toBe("Your bot needs your approval.");
    expect(
      approvalSpeechText("B", { id: "x", name: "n", title: "a".repeat(300) }).length,
    ).toBeLessThan(160);
  });
});
