import { describe, expect, it } from "vitest";
import type { AgentManagerEvent } from "../../../../server/agent/agent-manager.js";
import { watchHandoffTargets, type HandoffTargetResult } from "./watch.js";

function harness() {
  let callback: (event: AgentManagerEvent) => void = () => {};
  const results: HandoffTargetResult[] = [];
  watchHandoffTargets(
    (cb) => {
      callback = cb;
      return () => {};
    },
    (result) => results.push(result),
  );
  const state = (id: string, run: string | null) =>
    callback({ type: "agent_state", agent: { id, activeForegroundTurnId: run } } as never);
  const stream = (agentId: string, event: Record<string, unknown>) =>
    callback({ type: "agent_stream", agentId, event } as never);
  const say = (agentId: string, text: string) =>
    stream(agentId, { type: "timeline", item: { type: "assistant_message", text } });
  return { results, state, stream, say };
}

describe("handoff target watch", () => {
  it("reports the target's last reply for the turn that finished", () => {
    const h = harness();
    h.state("b", "run-1");
    h.stream("b", { type: "turn_started" });
    h.say("b", "Checked ");
    h.stream("b", { type: "timeline", item: { type: "tool_call" } });
    h.say("b", "the dates.");
    h.stream("b", { type: "turn_completed" });
    expect(h.results).toEqual([
      { agentId: "b", outcome: "completed", progress: "Checked \n\nthe dates." },
    ]);
  });

  it("reports a failed or canceled turn with its reason", () => {
    const h = harness();
    h.state("b", "run-1");
    h.stream("b", { type: "turn_started" });
    h.stream("b", { type: "turn_failed", error: "Provider overloaded" });
    h.state("b", "run-2");
    h.stream("b", { type: "turn_started" });
    h.stream("b", { type: "turn_canceled", reason: "Stopped" });
    expect(h.results).toEqual([
      { agentId: "b", outcome: "failed", progress: "Provider overloaded" },
      { agentId: "b", outcome: "failed", progress: "Stopped" },
    ]);
  });

  it("ignores replayed turns with no live run and never reports one run twice", () => {
    const h = harness();
    h.stream("b", { type: "turn_started" });
    h.say("b", "Old reply");
    h.stream("b", { type: "turn_completed" });
    expect(h.results).toEqual([]);
    h.state("b", "run-1");
    h.stream("b", { type: "turn_started" });
    h.say("b", "One");
    h.stream("b", { type: "turn_completed" });
    h.stream("b", { type: "turn_completed" });
    expect(h.results).toHaveLength(1);
  });
});
