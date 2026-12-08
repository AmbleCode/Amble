import { describe, expect, it } from "vitest";
import { CROSS_HOST_SESSION_MODE_DENIED, agentFollowupModeRefusal } from "./index.js";

describe("agent follow-up modes", () => {
  it("refuses a mode that rides a message from another agent", () => {
    expect(
      agentFollowupModeRefusal({ sourceAgentId: "remote-agent", sessionMode: "full-access" }),
    ).toContain(CROSS_HOST_SESSION_MODE_DENIED);
  });

  it("leaves a person's message with a mode alone", () => {
    expect(agentFollowupModeRefusal({ sessionMode: "plan" })).toBeNull();
  });

  it("leaves an ordinary follow-up without a mode alone", () => {
    expect(agentFollowupModeRefusal({ sourceAgentId: "remote-agent" })).toBeNull();
  });
});
