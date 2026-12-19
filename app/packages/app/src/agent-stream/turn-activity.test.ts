import { describe, expect, it } from "vitest";
import { deriveTurnActivity } from "./turn-activity";
import type { StreamItem } from "@/types/stream";

const at = new Date("2026-12-18T00:00:00Z");

const user: StreamItem = { kind: "user_message", id: "u", text: "Check tests", timestamp: at };

function tool(name: string, running: boolean): StreamItem {
  return {
    kind: "tool_call",
    id: `t-${name}`,
    timestamp: at,
    payload: {
      source: "agent",
      data: {
        provider: "claude",
        callId: `call-${name}`,
        name,
        status: running ? "running" : "completed",
        error: null,
        detail: { type: "unknown", input: null, output: null },
      },
    },
  };
}

describe("deriveTurnActivity", () => {
  it("names the running tool", () => {
    expect(deriveTurnActivity([user, tool("bash", true)])).toEqual({
      kind: "tool",
      name: "bash",
    });
  });

  it("falls back to thinking after a completed tool or reasoning row", () => {
    expect(deriveTurnActivity([user, tool("bash", false)])).toEqual({ kind: "thinking" });
    expect(
      deriveTurnActivity([
        user,
        { kind: "thought", id: "th", text: "Looking", status: "loading", timestamp: at },
      ]),
    ).toEqual({ kind: "thinking" });
  });

  it("reports drafting from a streaming assistant reply and stops at the next user turn", () => {
    expect(
      deriveTurnActivity([
        user,
        { kind: "assistant_message", id: "a", text: "Here is", timestamp: at },
      ]),
    ).toEqual({ kind: "drafting" });
    expect(
      deriveTurnActivity([user, tool("bash", true), { ...user, id: "u2", text: "Another turn" }]),
    ).toBeNull();
  });
});
