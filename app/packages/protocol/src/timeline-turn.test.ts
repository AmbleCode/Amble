// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  createProviderImageMessageId,
  isProviderImageMessageId,
  isTimelineTurnTrigger,
} from "./timeline-turn.js";

describe("timeline turn triggers", () => {
  it.each([
    "heartbeat",
    "agent_message",
    "agent_finished",
    "agent_errored",
    "agent_needs_permission",
    "agent_closed",
  ])("a delivered %s prompt starts a turn", (name) => {
    expect(isTimelineTurnTrigger({ type: "tool_call", name })).toBe(true);
  });

  it("an ordinary tool call stays inside its turn", () => {
    expect(isTimelineTurnTrigger({ type: "tool_call", name: "Bash" })).toBe(false);
    expect(isTimelineTurnTrigger({ type: "user_message" })).toBe(true);
  });
});

describe("provider image message IDs", () => {
  it("constructs and recognizes synthetic tool-output image IDs", () => {
    const id = createProviderImageMessageId("call-42", 0);
    expect(id).toBe("tool-image:call-42:0");
    expect(isProviderImageMessageId(id)).toBe(true);
    expect(createProviderImageMessageId("  ")).toBeUndefined();
    expect(isProviderImageMessageId("step-64")).toBe(false);
    expect(isProviderImageMessageId(undefined)).toBe(false);
  });
});
